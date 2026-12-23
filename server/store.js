import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { list, put } from '@vercel/blob';
import { buildTypicalAnalytics } from './typicalPattern.js';

const BLOB_KEY = 'iitd-flyovers.json';
const THIRTY_DAYS_MS = 30 * 24 * 3600 * 1000;
const MAX_RECORDS = 15000;
const MIN_REAL_FOR_RECORDED_VIEW = 40;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_LOG_PATH = path.join(__dirname, '..', 'data', 'real-flyovers.json');

let memoryLog = null;
let lastBlobReadMs = 0;
let lastBlobWriteMs = 0;

function hasBlobToken() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function getIstHour(epochMs) {
  return new Date(epochMs + 5.5 * 3600 * 1000).getUTCHours();
}

export async function loadRecordedFlyovers(maxStaleMs = 25000) {
  const now = Date.now();
  if (memoryLog && now - lastBlobReadMs < maxStaleMs) {
    return memoryLog;
  }

  if (hasBlobToken()) {
    try {
      const { blobs } = await list({ prefix: BLOB_KEY, limit: 5 });
      const found = blobs.find((b) => b.pathname === BLOB_KEY);
      if (found?.url) {
        const res = await fetch(found.url, { cache: 'no-store' });
        if (res.ok) {
          const parsed = await res.json();
          if (Array.isArray(parsed)) {
            memoryLog = parsed;
            lastBlobReadMs = now;
            return memoryLog;
          }
        }
      }
      memoryLog = memoryLog || [];
      lastBlobReadMs = now;
      return memoryLog;
    } catch (err) {
      console.error('Blob read failed, using in-memory log:', err?.message || err);
      return memoryLog || [];
    }
  }

  // Local dev fallback: plain JSON file (zero SQLite bloat)
  try {
    if (fs.existsSync(LOCAL_LOG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_LOG_PATH, 'utf-8'));
      if (Array.isArray(parsed)) {
        memoryLog = parsed;
        lastBlobReadMs = now;
        return memoryLog;
      }
    }
  } catch {}
  memoryLog = memoryLog || [];
  lastBlobReadMs = now;
  return memoryLog;
}

async function persistLog(records) {
  const now = Date.now();
  if (now - lastBlobWriteMs < 25000) return;
  lastBlobWriteMs = now;

  if (hasBlobToken()) {
    try {
      await put(BLOB_KEY, JSON.stringify(records), {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
      });
    } catch (err) {
      console.error('Blob write failed:', err?.message || err);
    }
    return;
  }

  try {
    fs.mkdirSync(path.dirname(LOCAL_LOG_PATH), { recursive: true });
    fs.writeFileSync(LOCAL_LOG_PATH, JSON.stringify(records));
  } catch {}
}

/**
 * Records real airborne planes passing within 4.8 km of IIT Delhi into persistent storage.
 * Deduplicates each plane within a 20-minute window and retains closest-pass altitude/speed.
 */
export async function recordRealFlyovers(airbornePlanes) {
  const overhead = airbornePlanes.filter(
    (a) =>
      a.intent !== 'on_ground' &&
      a.distToIitdKm <= 4.8 &&
      a.altitudeAglM != null &&
      a.altitudeAglM <= 4800
  );
  if (overhead.length === 0) return 0;

  const now = Date.now();
  const cutoff = now - THIRTY_DAYS_MS;
  const records = (await loadRecordedFlyovers(20000)).filter((r) => r.ts >= cutoff);
  let changed = false;

  for (const a of overhead) {
    const twentyMinAgo = now - 20 * 60 * 1000;
    const existing = records.find((r) => r.hex === a.icao24 && r.ts >= twentyMinAgo);

    const cityObj =
      a.intent === 'landing_delhi'
        ? a.origin
        : a.intent === 'takeoff_delhi'
          ? a.destination
          : null;

    if (existing) {
      if (a.distToIitdKm < existing.distKm) {
        existing.distKm = a.distToIitdKm;
        existing.altM = a.altitudeAglM;
        existing.spd = a.speedKmh ?? existing.spd;
        changed = true;
      }
      if (!existing.iata && cityObj?.iata) {
        existing.iata = cityObj.iata;
        existing.city = cityObj.city;
        existing.flag = cityObj.flag;
        existing.lat = cityObj.lat;
        existing.lon = cityObj.lon;
        existing.domestic = cityObj.country === 'India';
        changed = true;
      }
      existing.ts = now;
    } else {
      records.push({
        hex: a.icao24,
        cs: a.callsign,
        intent: a.intent,
        ts: now,
        h: getIstHour(now),
        distKm: a.distToIitdKm,
        altM: a.altitudeAglM,
        spd: a.speedKmh ?? 270,
        iata: cityObj?.iata || null,
        city: cityObj?.city || null,
        flag: cityObj?.flag || null,
        lat: cityObj?.lat ?? null,
        lon: cityObj?.lon ?? null,
        domestic: cityObj ? cityObj.country === 'India' : null,
      });
      changed = true;
    }
  }

  if (records.length > MAX_RECORDS) {
    records.splice(0, records.length - MAX_RECORDS);
  }
  memoryLog = records;
  if (changed) {
    await persistLog(records);
  }
  return records.length;
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * Pure aggregation function — unit-tested directly.
 */
export function aggregateRecordedFlyovers(records, horizon, nowMs = Date.now()) {
  const days = horizon === '30d' ? 30 : horizon === '7d' ? 7 : 1;
  const startMs = nowMs - days * 24 * 3600 * 1000;
  const inWindow = records.filter((r) => r.ts >= startMs);

  // If we don't have enough real recorded passes yet, be 100% honest and serve the labeled typical pattern
  // alongside the real recorded count!
  if (inWindow.length < MIN_REAL_FOR_RECORDED_VIEW) {
    return buildTypicalAnalytics(horizon, inWindow.length, records.length);
  }

  const arrivals = inWindow.filter((r) => r.intent === 'landing_delhi');
  const departures = inWindow.filter((r) => r.intent === 'takeoff_delhi');
  const firstTs = Math.min(...inWindow.map((r) => r.ts));
  const spanHours = Math.max(1, Math.min(days * 24, (nowMs - firstTs) / 3600000));
  const spanDays = Math.max(1 / 24, spanHours / 24);

  const hourly = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    arrivals: 0,
    departures: 0,
    total: 0,
    avgPerDay: 0,
  }));
  for (const r of inWindow) {
    if (r.h >= 0 && r.h < 24) {
      if (r.intent === 'landing_delhi') hourly[r.h].arrivals++;
      else if (r.intent === 'takeoff_delhi') hourly[r.h].departures++;
      hourly[r.h].total++;
    }
  }
  for (const slot of hourly) {
    slot.avgPerDay = Number((slot.total / Math.max(1, spanDays)).toFixed(1));
  }

  const byTotal = [...hourly].sort((a, b) => b.total - a.total);
  const peak = byTotal[0];
  const quietest = byTotal[byTotal.length - 1];

  function groupCities(list) {
    const map = new Map();
    for (const r of list) {
      if (!r.iata || !r.city) continue;
      if (!map.has(r.iata)) {
        map.set(r.iata, {
          iata: r.iata,
          city: r.city,
          flag: r.flag || '🌍',
          lat: r.lat,
          lon: r.lon,
          domestic: Boolean(r.domestic),
          count: 0,
          altSum: 0,
        });
      }
      const e = map.get(r.iata);
      e.count++;
      e.altSum += r.altM;
    }
    const denom = Array.from(map.values()).reduce((s, x) => s + x.count, 0) || 1;
    return Array.from(map.values())
      .map((x) => ({
        iata: x.iata,
        city: x.city,
        flag: x.flag,
        lat: x.lat,
        lon: x.lon,
        domestic: x.domestic,
        count: x.count,
        sharePct: Number(((x.count / denom) * 100).toFixed(1)),
        avgAltM: Math.round(x.altSum / x.count),
      }))
      .sort((a, b) => b.count - a.count);
  }

  const flightsPerDay = Math.round(inWindow.length / spanDays);
  const knownDomestic = inWindow.filter((r) => r.domestic !== null);
  const domesticPct = knownDomestic.length
    ? Math.round((knownDomestic.filter((r) => r.domestic).length / knownDomestic.length) * 100)
    : 70;
  const totalMovements = Math.max(1, arrivals.length + departures.length);
  const arrPct = Math.round((arrivals.length / totalMovements) * 100);

  return {
    horizon,
    dataOrigin: 'recorded',
    recordedWindowCount: inWindow.length,
    recordedAllTimeCount: records.length,
    summary: {
      flightsPerDay,
      avgMinutesBetween: flightsPerDay > 0 ? Number(((24 * 60) / flightsPerDay).toFixed(1)) : null,
      arrivalsSharePct: arrPct,
      departuresSharePct: 100 - arrPct,
      domesticPct,
      medianArrAltM: median(arrivals.map((r) => r.altM)) || 510,
      medianDepAltM: median(departures.map((r) => r.altM)) || 1180,
      lowestAltM: Math.min(...inWindow.map((r) => r.altM)),
      medianArrSpeedKmh: median(arrivals.map((r) => r.spd)) || 270,
      medianDepSpeedKmh: median(departures.map((r) => r.spd)) || 395,
      peakHourIst: peak.hour,
      peakHourAvg: peak.avgPerDay,
      quietestHourIst: quietest.hour,
      quietestHourAvg: quietest.avgPerDay,
    },
    hourly,
    topOrigins: groupCities(arrivals),
    topDestinations: groupCities(departures),
  };
}

export async function getAnalytics(horizon = '24h') {
  const records = await loadRecordedFlyovers();
  return aggregateRecordedFlyovers(records, horizon);
}
