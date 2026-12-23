import {
  DEL_AIRPORT,
  DEL_RUNWAYS,
  IITD_CAMPUS_POLYGON,
  IITD_CENTER,
  classifyFlightIntent,
  haversineKm,
  inferRunwayFlow,
  isoToFlag,
  normalizeCityName,
  validateRouteForIntent,
} from './flightMath.js';
import { recordRealFlyovers } from './store.js';
import { AIRLINE_NAMES } from './typicalPattern.js';

const USER_AGENT = 'SkyOverIITD/2.0';
const FT_TO_M = 0.3048;
const KT_TO_KMH = 1.852;
const FPM_TO_MS = 0.00508;

const routeCache = new Map(); // callsign -> { data, ts }
const trailStore = new Map(); // icao24 -> [{ lat, lon, ts }]
let cachedSnapshot = null;
let inflight = null;

async function fetchJson(url, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupRoute(callsign) {
  if (!callsign || callsign.length < 4) return null;
  const cached = routeCache.get(callsign);
  if (cached && Date.now() - cached.ts < 6 * 3600 * 1000) {
    return cached.data;
  }
  const res = await fetchJson(
    `https://api.adsbdb.com/v0/callsign/${encodeURIComponent(callsign)}`,
    3200
  );
  const fr = res?.response?.flightroute;
  const parsed =
    fr && typeof fr === 'object'
      ? {
          airlineName: fr.airline?.name || null,
          origin: fr.origin?.iata_code
            ? {
                iata: fr.origin.iata_code,
                city: normalizeCityName(fr.origin.municipality || fr.origin.name),
                country: fr.origin.country_name || '',
                flag: isoToFlag(fr.origin.country_iso_name || ''),
                lat: fr.origin.latitude ?? null,
                lon: fr.origin.longitude ?? null,
              }
            : null,
          destination: fr.destination?.iata_code
            ? {
                iata: fr.destination.iata_code,
                city: normalizeCityName(fr.destination.municipality || fr.destination.name),
                country: fr.destination.country_name || '',
                flag: isoToFlag(fr.destination.country_iso_name || ''),
                lat: fr.destination.latitude ?? null,
                lon: fr.destination.longitude ?? null,
              }
            : null,
        }
      : null;

  routeCache.set(callsign, { data: parsed, ts: Date.now() });
  return parsed;
}

async function pollNow() {
  const now = Date.now();
  const raw = await fetchJson(
    `https://opendata.adsb.fi/api/v2/lat/${IITD_CENTER.lat}/lon/${IITD_CENTER.lon}/dist/30`,
    6500
  );
  const list = Array.isArray(raw?.aircraft) ? raw.aircraft : [];

  const parsedRaw = [];
  for (const a of list) {
    if (a.lat == null || a.lon == null || !a.hex) continue;
    const distToIitdKm = Number(
      haversineKm(a.lat, a.lon, IITD_CENTER.lat, IITD_CENTER.lon).toFixed(2)
    );
    if (distToIitdKm > 55) continue;

    const icao24 = String(a.hex).toLowerCase().trim();
    const callsign = String(a.flight || '').trim().toUpperCase();
    const onGround = a.alt_baro === 'ground' || a.alt_geom === 'ground';
    const altFt =
      typeof a.alt_geom === 'number'
        ? a.alt_geom
        : typeof a.alt_baro === 'number'
          ? a.alt_baro
          : null;
    const altitudeAglM = onGround
      ? 0
      : altFt != null
        ? Math.max(30, Math.round(altFt * FT_TO_M) - IITD_CENTER.elevationM)
        : null;
    const navAltM =
      typeof a.nav_altitude_mcp === 'number'
        ? Math.max(0, Math.round(a.nav_altitude_mcp * FT_TO_M) - IITD_CENTER.elevationM)
        : null;
    const speedKmh = typeof a.gs === 'number' ? Math.round(a.gs * KT_TO_KMH) : null;
    const trackDeg = typeof a.track === 'number' ? Math.round(a.track) : null;
    const verticalRateMs =
      typeof a.baro_rate === 'number'
        ? Number((a.baro_rate * FPM_TO_MS).toFixed(1))
        : typeof a.geom_rate === 'number'
          ? Number((a.geom_rate * FPM_TO_MS).toFixed(1))
          : null;

    const intent = classifyFlightIntent({
      lat: Number(a.lat),
      lon: Number(a.lon),
      altitudeAglM,
      verticalRateMs,
      trackDeg,
      navAltM,
      onGround,
    });

    parsedRaw.push({
      icao24,
      callsign: callsign || icao24.toUpperCase(),
      rawCallsign: callsign,
      aircraftDesc: a.desc || 'Passenger Jet',
      lat: Number(a.lat),
      lon: Number(a.lon),
      altitudeAglM,
      speedKmh,
      trackDeg,
      verticalRateMs,
      distToIitdKm,
      intent,
      seenPosSec: typeof a.seen_pos === 'number' ? a.seen_pos : 0,
    });
  }

  // Enrich up to 10 closest airborne callsigns concurrently (fast, cached 6h)
  const airborneRaw = parsedRaw
    .filter((a) => a.intent !== 'on_ground')
    .sort((a, b) => a.distToIitdKm - b.distToIitdKm);

  await Promise.race([
    Promise.allSettled(airborneRaw.slice(0, 10).map((a) => lookupRoute(a.rawCallsign))),
    new Promise((r) => setTimeout(r, 2400)),
  ]);

  const activeHexes = new Set();
  const airborne = [];

  for (const a of airborneRaw) {
    activeHexes.add(a.icao24);
    const cachedRoute = routeCache.get(a.rawCallsign)?.data || null;
    const validRoute = validateRouteForIntent(a.intent, cachedRoute);

    const prefix = a.rawCallsign.slice(0, 3);
    const airlineName =
      cachedRoute?.airlineName || AIRLINE_NAMES[prefix] || 'Commercial Flight';

    const trail = trailStore.get(a.icao24) || [];
    const last = trail[trail.length - 1];
    if (!last || Math.abs(last.lat - a.lat) > 0.0002 || Math.abs(last.lon - a.lon) > 0.0002) {
      trail.push({ lat: a.lat, lon: a.lon, ts: now });
      if (trail.length > 24) trail.shift();
      trailStore.set(a.icao24, trail);
    }

    airborne.push({
      icao24: a.icao24,
      callsign: a.callsign,
      airlineName,
      aircraftDesc: a.aircraftDesc,
      lat: a.lat,
      lon: a.lon,
      altitudeAglM: a.altitudeAglM,
      speedKmh: a.speedKmh,
      trackDeg: a.trackDeg,
      verticalRateMs: a.verticalRateMs,
      distToIitdKm: a.distToIitdKm,
      intent: a.intent,
      seenPosSec: a.seenPosSec,
      origin: validRoute?.origin || null,
      destination: validRoute?.destination || null,
      trail: trail.map((p) => [p.lat, p.lon]),
    });
  }

  for (const [hex, pts] of trailStore.entries()) {
    if (!activeHexes.has(hex)) {
      const last = pts[pts.length - 1];
      if (!last || now - last.ts > 4 * 60 * 1000) trailStore.delete(hex);
    }
  }

  // Record real IITD corridor flyovers persistently (Vercel Blob in prod, JSON locally)
  const recordedTotal = await recordRealFlyovers(airborne);

  cachedSnapshot = {
    updatedAt: now,
    recordedTotal,
    flow: inferRunwayFlow(airborne),
    aircraft: airborne,
    campus: {
      center: IITD_CENTER,
      delAirport: DEL_AIRPORT,
      polygon: IITD_CAMPUS_POLYGON,
      runways: DEL_RUNWAYS,
    },
  };
  return cachedSnapshot;
}

export async function getLiveSky(maxAgeMs = 8000) {
  if (cachedSnapshot && Date.now() - cachedSnapshot.updatedAt < maxAgeMs) {
    return cachedSnapshot;
  }
  if (!inflight) {
    inflight = pollNow().finally(() => {
      inflight = null;
    });
  }
  return await inflight;
}
