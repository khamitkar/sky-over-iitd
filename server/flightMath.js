export const IITD_CENTER = {
  lat: 28.545,
  lon: 77.1926,
  elevationM: 228,
};

export const DEL_AIRPORT = {
  lat: 28.5562,
  lon: 77.1,
  elevationM: 237,
};

export const IITD_CAMPUS_POLYGON = [
  [28.5498, 77.1856],
  [28.5494, 77.1922],
  [28.5476, 77.1984],
  [28.5427, 77.1986],
  [28.5403, 77.1942],
  [28.5396, 77.1872],
  [28.5432, 77.1834],
  [28.5472, 77.1836],
];

export const DEL_RUNWAYS = [
  { id: '09/27', west: [28.5685, 77.0846], east: [28.5664, 77.1135], overIITD: false },
  { id: '10/28', west: [28.5637, 77.081], east: [28.5562, 77.118], overIITD: true },
  { id: '11R/29L', west: [28.5504, 77.0778], east: [28.5416, 77.1204], overIITD: true },
  { id: '11L/29R', west: [28.5446, 77.0802], east: [28.5359, 77.1225], overIITD: false },
];

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_R_KM = 6371;

export function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) ** 2;
  return EARTH_R_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(lat1, lon1, lat2, lon2) {
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
}

export function angularDiffDeg(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

export function normalizeCityName(name) {
  if (!name) return '';
  const trimmed = String(name).trim();
  const map = {
    bangalore: 'Bengaluru',
    bombay: 'Mumbai',
    calcutta: 'Kolkata',
    madras: 'Chennai',
    'vasco da gama': 'Goa',
    'shanghai (pudong)': 'Shanghai',
    'new delhi': 'Delhi',
  };
  return map[trimmed.toLowerCase()] || trimmed;
}

export function isoToFlag(iso = '') {
  if (!iso || iso.length !== 2) return '🌍';
  const code = iso.toUpperCase();
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

/**
 * Classifies what a plane near IIT Delhi is physically doing using kinematics first
 * (never trusting stale route tables over actual flight physics).
 * Returns: 'landing_delhi' | 'takeoff_delhi' | 'passing_over' | 'on_ground'
 */
export function classifyFlightIntent({
  lat,
  lon,
  altitudeAglM,
  verticalRateMs,
  trackDeg,
  navAltM = null,
  onGround = false,
}) {
  if (onGround) return 'on_ground';

  const distToDel = haversineKm(lat, lon, DEL_AIRPORT.lat, DEL_AIRPORT.lon);
  const bearingToDel = bearingDeg(lat, lon, DEL_AIRPORT.lat, DEL_AIRPORT.lon);
  const headingToDel = trackDeg != null ? angularDiffDeg(trackDeg, bearingToDel) : 90;
  const alt = altitudeAglM ?? 1500;
  const vr = verticalRateMs ?? 0;

  // High cruising jet (> 6,200 m and not steeply climbing/descending) is passing over Delhi
  if (alt > 6200 && Math.abs(vr) < 3.5) {
    return 'passing_over';
  }

  // Steep climb away from Delhi Airport — even above 5,200 m (fixes high climb-outs like IGO690!)
  if (distToDel < 58 && (vr >= 2.2 || (navAltM != null && navAltM - alt > 1200 && vr >= 0.8))) {
    return 'takeoff_delhi';
  }

  // Active descent into Delhi Airport corridor
  if (distToDel < 52 && alt < 4500 && (vr <= -1.2 || (navAltM != null && alt - navAltM > 400 && vr <= 0.5))) {
    return 'landing_delhi';
  }

  // Low final approach aligned with Runways 27 / 28 / 29 (east of DEL heading ~271-285 deg)
  if (
    lon > DEL_AIRPORT.lon &&
    distToDel < 32 &&
    alt < 2200 &&
    trackDeg != null &&
    angularDiffDeg(trackDeg, 279) < 22 &&
    vr <= 1.0
  ) {
    return 'landing_delhi';
  }

  // Low aircraft heading straight toward DEL (< 20 km, < 1,800 m)
  if (distToDel < 20 && alt < 1800 && headingToDel < 45 && vr <= 1.2) {
    return 'landing_delhi';
  }

  // Level medium/high flight cruising past Delhi (e.g. AXB124 at 3,209m, vr 0.3 m/s, hdg 64 deg)
  return 'passing_over';
}

/**
 * Discards stale or mismatched community routes (e.g., Bengaluru -> Calicut on a plane
 * physically descending onto Delhi Runway 27).
 */
export function validateRouteForIntent(intent, route) {
  if (!route || !route.origin?.iata || !route.destination?.iata) return null;
  const orig = route.origin.iata.toUpperCase();
  const dest = route.destination.iata.toUpperCase();

  if (intent === 'landing_delhi') {
    return dest === 'DEL' && orig !== 'DEL' ? route : null;
  }
  if (intent === 'takeoff_delhi') {
    return orig === 'DEL' && dest !== 'DEL' ? route : null;
  }
  if (intent === 'passing_over') {
    return orig !== 'DEL' && dest !== 'DEL' ? route : null;
  }
  return route;
}

/**
 * Predicts an aircraft's new lat/lon after elapsedSec using real ground speed & heading.
 */
export function extrapolatePosition({ lat, lon, speedKmh, trackDeg, elapsedSec }) {
  if (!speedKmh || speedKmh < 30 || trackDeg == null || elapsedSec <= 0) {
    return { lat, lon };
  }
  const distKm = (speedKmh / 3600) * elapsedSec;
  const rad = trackDeg * DEG2RAD;
  const dLat = (distKm * Math.cos(rad)) / 110.574;
  const dLon = (distKm * Math.sin(rad)) / (111.32 * Math.cos(lat * DEG2RAD));
  return { lat: lat + dLat, lon: lon + dLon };
}

export function inferRunwayFlow(airborne) {
  let landing = 0;
  let takeoff = 0;
  let passing = 0;
  let eastTakeoffOverIitd = 0;
  let westLandingOverIitd = 0;

  for (const a of airborne) {
    if (a.intent === 'landing_delhi') {
      landing++;
      if (a.distToIitdKm < 28 && a.trackDeg != null && angularDiffDeg(a.trackDeg, 280) < 35) {
        westLandingOverIitd++;
      }
    } else if (a.intent === 'takeoff_delhi') {
      takeoff++;
      if (a.distToIitdKm < 28 && a.trackDeg != null && angularDiffDeg(a.trackDeg, 103) < 35) {
        eastTakeoffOverIitd++;
      }
    } else if (a.intent === 'passing_over') {
      passing++;
    }
  }

  const mode =
    eastTakeoffOverIitd > westLandingOverIitd && eastTakeoffOverIitd >= 1
      ? 'eastbound_takeoffs'
      : 'westbound_landings';

  return { mode, landing, takeoff, passing };
}
