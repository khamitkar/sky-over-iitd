import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Redis } from '@upstash/redis';
import { buildTypicalAnalytics } from './typicalPattern.js';

const DAY_KEY_PREFIX = 'iitd:d:';
const TOTAL_COUNT_KEY = 'iitd:total_count';
const THIRTY_DAYS_MS = 30 * 24 * 3600 * 1000;
const DAY_TTL_SEC = 31 * 86400;
const TWENTY_MIN_MS = 20 * 60 * 1000;
const MAX_RECORDS = 15000;
const MIN_REAL_FOR_RECORDED_VIEW = 40;
const ANALYTICS_CACHE_TTL_MS = 90_000;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_LOG_PATH = path.join(__dirname, '..', 'data', 'real-flyovers.json');

let redisClient;
const seenPasses = new Map(); // icao24 -> { dayKey, passKey, ts, distKm, hasCity }
const ttlDaysSet = new Set();
const analyticsCache = new Map(); // horizon -> { data, ts }
let cachedTotalCount = 0;
let totalCountLoaded = false;
let localMemoryLog = null;

function cleanEnv(val) {
  return String(val || '').trim().replace(/^["']|["']$/g, '');
}

function getRedis() {
  if (redisClient !== undefined) return redisClient;
  const url = cleanEnv(process.env.UPSTASH_REDIS_REST_URL);
  const token = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
  redisClient = url && token ? new Redis({ url, token }) : null;
  return redisClient;
}

function getIstHour(epochMs) {
  return new Date(epochMs + 5.5 * 3600 * 1000).getUTCHours();
}

export function dayKeyFor(epochMs = Date.now()) {
  return `${DAY_KEY_PREFIX}${new Date(epochMs).toISOString().slice(0, 10)}`;
}

export function recentDayKeys(days, nowMs = Date.now()) {
  const keys = [];
  for (let i = 0; i <= days; i++) {
    keys.push(dayKeyFor(nowMs - i * 86400 * 1000));
  }
  return keys;
}

function buildRecord(a, cityObj, now) {
  return {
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
  };
}

function loadLocalLog() {
  if (localMemoryLog) return localMemoryLog;
  try {
    if (fs.existsSync(LOCAL_LOG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_LOG_PATH, 'utf-8'));
      if (Array.isArray(parsed)) {
        localMemoryLog = parsed;
        return localMemoryLog;
      }
    }
  } catch {}
  localMemoryLog = [];
  return localMemoryLog;
}

function saveLocalLog(records) {
  try {
    fs.mkdirSync(path.dirname(LOCAL_LOG_PATH), { recursive: true });
    fs.writeFileSync(LOCAL_LOG_PATH, JSON.stringify(records));
  } catch {}
}

/**
 * Records real airborne planes passing within 4.8 km of IIT Delhi.
 * Uses daily Upstash Redis Hashes with in-memory dedup to stay well inside free tier limits.
 */
export async function recordRealFlyovers(airbornePlanes) {
  const overhead = airbornePlanes.filter(
    (a) =>
      a.intent !== 'on_ground' &&
      a.distToIitdKm <= 4.8 &&
      a.altitudeAglM != null &&
      a.altitudeAglM <= 4800
  );
  if (overhead.length === 0) return cachedTotalCount;

  const now = Date.now();
  const redis = getRedis();

  if (redis) {
    for (const [hex, state] of seenPasses.entries()) {
      if (now - state.ts >= TWENTY_MIN_MS) seenPasses.delete(hex);
    }

    const updatesByDay = new Map();
    const pendingSeen = [];

    for (const a of overhead) {
      const cityObj =
        a.intent === 'landing_delhi'
          ? a.origin
          : a.intent === 'takeoff_delhi'
            ? a.destination
            : null;
      const hasCity = Boolean(cityObj?.iata);
      const prev = seenPasses.get(a.icao24);
      const withinWindow = prev && now - prev.ts < TWENTY_MIN_MS;
      const dayKey = withinWindow ? prev.dayKey : dayKeyFor(now);
      const passKey = withinWindow
        ? prev.passKey
        : `${a.icao24}:${Math.floor(now / TWENTY_MIN_MS)}`;

      if (withinWindow) {
        const distImproved = a.distToIitdKm <= prev.distKm - 0.5;
        const newCity = hasCity && !prev.hasCity;
        if (!distImproved && !newCity) continue;
      }

      if (!updatesByDay.has(dayKey)) updatesByDay.set(dayKey, {});
      updatesByDay.get(dayKey)[passKey] = JSON.stringify(buildRecord(a, cityObj, now));
      pendingSeen.push({
        hex: a.icao24,
        state: {
          dayKey,
          passKey,
          ts: withinWindow ? prev.ts : now,
          distKm: withinWindow ? Math.min(prev.distKm, a.distToIitdKm) : a.distToIitdKm,
          hasCity: withinWindow ? prev.hasCity || hasCity : hasCity,
        },
      });
    }

    let totalAdded = 0;
    try {
      for (const [dayKey, fields] of updatesByDay.entries()) {
        const added = await redis.hset(dayKey, fields);
        totalAdded += Number(added || 0);
        if (!ttlDaysSet.has(dayKey)) {
          await redis.expire(dayKey, DAY_TTL_SEC);
          ttlDaysSet.add(dayKey);
        }
      }
      if (totalAdded > 0) {
        const nextTotal = await redis.incrby(TOTAL_COUNT_KEY, totalAdded);
        cachedTotalCount = Number(nextTotal || 0);
        totalCountLoaded = true;
        analyticsCache.clear();
      } else if (!totalCountLoaded) {
        const current = await redis.get(TOTAL_COUNT_KEY);
        cachedTotalCount = Number(current || 0);
        totalCountLoaded = true;
      }
      for (const item of pendingSeen) {
        seenPasses.set(item.hex, item.state);
      }
    } catch (err) {
      console.error('Upstash Redis write failed:', err?.message || err);
    }
    return cachedTotalCount;
  }

  // Local dev fallback: plain JSON file
  const cutoff = now - THIRTY_DAYS_MS;
  const records = loadLocalLog().filter((r) => r.ts >= cutoff);
  let changed = false;

  for (const a of overhead) {
    const existing = records.find((r) => r.hex === a.icao24 && r.ts >= now - TWENTY_MIN_MS);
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
      records.push(buildRecord(a, cityObj, now));
      changed = true;
    }
  }

  if (records.length > MAX_RECORDS) {
    records.splice(0, records.length - MAX_RECORDS);
  }
  localMemoryLog = records;
  if (changed) {
    saveLocalLog(records);
    analyticsCache.clear();
  }
  cachedTotalCount = records.length;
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
export function aggregateRecordedFlyovers(
  records,
  horizon,
  nowMs = Date.now(),
  allTimeCount = records.length
) {
  const days = horizon === '30d' ? 30 : horizon === '7d' ? 7 : 1;
  const startMs = nowMs - days * 24 * 3600 * 1000;
  const inWindow = records.filter((r) => r.ts >= startMs);
  const recordedAllTimeCount = Math.max(Number(allTimeCount || 0), records.length);

  if (inWindow.length < MIN_REAL_FOR_RECORDED_VIEW) {
    return buildTypicalAnalytics(horizon, inWindow.length, recordedAllTimeCount);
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
    recordedAllTimeCount,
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
  const now = Date.now();
  const cached = analyticsCache.get(horizon);
  if (cached && now - cached.ts < ANALYTICS_CACHE_TTL_MS) {
    return cached.data;
  }

  const redis = getRedis();
  if (redis) {
    const days = horizon === '30d' ? 30 : horizon === '7d' ? 7 : 1;
    const keys = recentDayKeys(days, now);
    try {
      const pipeline = redis.pipeline();
      for (const k of keys) pipeline.hvals(k);
      pipeline.get(TOTAL_COUNT_KEY);
      const results = await pipeline.exec();

      const records = [];
      for (let i = 0; i < keys.length; i++) {
        const vals = results?.[i];
        if (!Array.isArray(vals)) continue;
        for (const v of vals) {
          if (!v) continue;
          try {
            const parsed = typeof v === 'string' ? JSON.parse(v) : v;
            if (parsed && typeof parsed === 'object' && typeof parsed.ts === 'number') {
              records.push(parsed);
            }
          } catch {}
        }
      }
      const rawTotal = results?.[keys.length];
      const allTimeCount = Math.max(Number(rawTotal || 0), records.length);
      cachedTotalCount = allTimeCount;
      totalCountLoaded = true;

      const data = aggregateRecordedFlyovers(records, horizon, now, allTimeCount);
      analyticsCache.set(horizon, { data, ts: now });
      return data;
    } catch (err) {
      console.error('Upstash Redis read failed:', err?.message || err);
      return buildTypicalAnalytics(horizon, 0, cachedTotalCount);
    }
  }

  const records = loadLocalLog();
  const data = aggregateRecordedFlyovers(records, horizon, now, records.length);
  analyticsCache.set(horizon, { data, ts: now });
  return data;
}
