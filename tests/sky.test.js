import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyFlightIntent,
  extrapolatePosition,
  normalizeCityName,
  validateRouteForIntent,
} from '../server/flightMath.js';
import {
  aggregateRecordedFlyovers,
  dayKeyFor,
  recentDayKeys,
} from '../server/store.js';

test('classifies real observed Delhi aircraft intents accurately', () => {
  // CES563: descending at 336m onto Runway 28
  assert.equal(
    classifyFlightIntent({
      lat: 28.53,
      lon: 77.22,
      altitudeAglM: 336,
      verticalRateMs: -4.2,
      trackDeg: 284,
      onGround: false,
    }),
    'landing_delhi'
  );

  // IGO690: high climb-out at 5,289m climbing +9.4 m/s (previously misclassified as overflight!)
  assert.equal(
    classifyFlightIntent({
      lat: 28.32,
      lon: 77.45,
      altitudeAglM: 5289,
      verticalRateMs: 9.4,
      trackDeg: 134,
      onGround: false,
    }),
    'takeoff_delhi'
  );

  // AXB124: level flight eastbound at 3,209m, vr 0.3 m/s, 49km out — NOT landing at Delhi
  assert.equal(
    classifyFlightIntent({
      lat: 28.49,
      lon: 76.84,
      altitudeAglM: 3209,
      verticalRateMs: 0.3,
      trackDeg: 64,
      onGround: false,
    }),
    'passing_over'
  );

  // High international overflight at 10,500m level
  assert.equal(
    classifyFlightIntent({
      lat: 28.55,
      lon: 77.19,
      altitudeAglM: 10500,
      verticalRateMs: 0,
      trackDeg: 118,
      onGround: false,
    }),
    'passing_over'
  );

  // Ground taxiing plane
  assert.equal(
    classifyFlightIntent({
      lat: 28.56,
      lon: 77.11,
      altitudeAglM: 0,
      verticalRateMs: 0,
      trackDeg: 270,
      onGround: true,
    }),
    'on_ground'
  );
});

test('rejects stale/mismatched ADSBDB routes (e.g., AXB1365 BLR->CCJ while landing in Delhi)', () => {
  const staleRoute = {
    origin: { iata: 'BLR', city: 'Bengaluru' },
    destination: { iata: 'CCJ', city: 'Calicut' },
  };
  assert.equal(validateRouteForIntent('landing_delhi', staleRoute), null);

  const validArrival = {
    origin: { iata: 'PVG', city: 'Shanghai' },
    destination: { iata: 'DEL', city: 'Delhi' },
  };
  assert.deepEqual(validateRouteForIntent('landing_delhi', validArrival), validArrival);
  assert.equal(validateRouteForIntent('takeoff_delhi', validArrival), null);

  const validOverflight = {
    origin: { iata: 'LHR', city: 'London' },
    destination: { iata: 'SIN', city: 'Singapore' },
  };
  assert.deepEqual(validateRouteForIntent('passing_over', validOverflight), validOverflight);
});

test('extrapolatePosition moves smoothly along heading & speed for 60fps dead reckoning', () => {
  // Moving due north (0 deg) at 360 km/h for 10 seconds => 1.0 km north (~0.00904 deg lat)
  const north = extrapolatePosition({
    lat: 28.545,
    lon: 77.1926,
    speedKmh: 360,
    trackDeg: 0,
    elapsedSec: 10,
  });
  assert.ok(north.lat > 28.553 && north.lat < 28.555);
  assert.ok(Math.abs(north.lon - 77.1926) < 0.0001);

  // Moving west-northwest (283 deg) moves north slightly and west strongly
  const wnw = extrapolatePosition({
    lat: 28.545,
    lon: 77.1926,
    speedKmh: 280,
    trackDeg: 283,
    elapsedSec: 10,
  });
  assert.ok(wnw.lat > 28.545);
  assert.ok(wnw.lon < 77.1926);
});

test('normalizes Indian & international city names cleanly', () => {
  assert.equal(normalizeCityName('Bangalore'), 'Bengaluru');
  assert.equal(normalizeCityName('Vasco da Gama'), 'Goa');
  assert.equal(normalizeCityName('Shanghai (Pudong)'), 'Shanghai');
});

test('honestly reports typical_pattern when <40 real records, and recorded when >=40', () => {
  const now = Date.now();
  const few = [
    { hex: 'a1', cs: 'IGO1', intent: 'landing_delhi', ts: now - 1000, h: 20, distKm: 1.2, altM: 480, spd: 270, iata: 'BOM', city: 'Mumbai', flag: '🇮🇳', lat: 19.09, lon: 72.87, domestic: true },
  ];
  const resTypical = aggregateRecordedFlyovers(few, '24h', now);
  assert.equal(resTypical.dataOrigin, 'typical_pattern');
  assert.equal(resTypical.recordedWindowCount, 1);

  const many = Array.from({ length: 45 }, (_, i) => ({
    hex: `h${i}`,
    cs: `IGO${i}`,
    intent: i % 4 === 0 ? 'takeoff_delhi' : 'landing_delhi',
    ts: now - i * 10 * 60 * 1000,
    h: 20,
    distKm: 1.5,
    altM: i % 4 === 0 ? 1100 : 500,
    spd: i % 4 === 0 ? 390 : 270,
    iata: 'BOM',
    city: 'Mumbai',
    flag: '🇮🇳',
    lat: 19.09,
    lon: 72.87,
    domestic: true,
  }));
  const resReal = aggregateRecordedFlyovers(many, '24h', now);
  assert.equal(resReal.dataOrigin, 'recorded');
  assert.equal(resReal.recordedWindowCount, 45);
  assert.equal(resReal.summary.medianArrAltM, 500);
  assert.equal(resReal.summary.medianDepAltM, 1100);
  assert.equal(resReal.topOrigins[0].city, 'Mumbai');
});

test('generates UTC day keys cleanly and preserves allTimeCount in analytics', () => {
  const fixedMs = Date.UTC(2026, 11, 25, 12, 0, 0);
  assert.equal(dayKeyFor(fixedMs), 'iitd:d:2026-12-25');

  const keys1 = recentDayKeys(1, fixedMs);
  assert.deepEqual(keys1, ['iitd:d:2026-12-25', 'iitd:d:2026-12-24']);
  assert.equal(recentDayKeys(7, fixedMs).length, 8);
  assert.equal(recentDayKeys(30, fixedMs).length, 31);

  const few = [
    { hex: 'a1', cs: 'IGO1', intent: 'landing_delhi', ts: fixedMs - 1000, h: 17, distKm: 1.2, altM: 480, spd: 270, iata: 'BOM', city: 'Mumbai', flag: '🇮🇳', lat: 19.09, lon: 72.87, domestic: true },
  ];
  const res = aggregateRecordedFlyovers(few, '24h', fixedMs, 123);
  assert.equal(res.dataOrigin, 'typical_pattern');
  assert.equal(res.recordedWindowCount, 1);
  assert.equal(res.recordedAllTimeCount, 123);
});
