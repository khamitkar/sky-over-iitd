// Static reference data for Indira Gandhi International Airport (DEL / VIDP).
// Always explicitly labeled as "Typical Delhi pattern" whenever real recorded flyovers
// have not yet filled the requested time window.

export const TYPICAL_CITIES = [
  { iata: 'BOM', city: 'Mumbai', flag: '🇮🇳', lat: 19.0896, lon: 72.8656, domestic: true, arrShare: 14.2, depShare: 13.6 },
  { iata: 'BLR', city: 'Bengaluru', flag: '🇮🇳', lat: 13.1986, lon: 77.7066, domestic: true, arrShare: 11.4, depShare: 11.9 },
  { iata: 'CCU', city: 'Kolkata', flag: '🇮🇳', lat: 22.6547, lon: 88.4467, domestic: true, arrShare: 7.9, depShare: 8.6 },
  { iata: 'HYD', city: 'Hyderabad', flag: '🇮🇳', lat: 17.2403, lon: 78.4294, domestic: true, arrShare: 7.4, depShare: 7.8 },
  { iata: 'MAA', city: 'Chennai', flag: '🇮🇳', lat: 12.9941, lon: 80.1709, domestic: true, arrShare: 5.5, depShare: 5.8 },
  { iata: 'PNQ', city: 'Pune', flag: '🇮🇳', lat: 18.5822, lon: 73.9197, domestic: true, arrShare: 5.1, depShare: 4.8 },
  { iata: 'AMD', city: 'Ahmedabad', flag: '🇮🇳', lat: 23.0772, lon: 72.6347, domestic: true, arrShare: 4.8, depShare: 4.2 },
  { iata: 'DXB', city: 'Dubai', flag: '🇦🇪', lat: 25.2532, lon: 55.3657, domestic: false, arrShare: 4.7, depShare: 4.2 },
  { iata: 'PAT', city: 'Patna', flag: '🇮🇳', lat: 25.5913, lon: 85.088, domestic: true, arrShare: 4.1, depShare: 4.6 },
  { iata: 'SXR', city: 'Srinagar', flag: '🇮🇳', lat: 33.9871, lon: 74.7743, domestic: true, arrShare: 3.9, depShare: 3.4 },
  { iata: 'LKO', city: 'Lucknow', flag: '🇮🇳', lat: 26.7606, lon: 80.8893, domestic: true, arrShare: 3.7, depShare: 4.2 },
  { iata: 'GOI', city: 'Goa', flag: '🇮🇳', lat: 15.3808, lon: 73.8314, domestic: true, arrShare: 3.5, depShare: 3.3 },
  { iata: 'GAU', city: 'Guwahati', flag: '🇮🇳', lat: 26.1061, lon: 91.5859, domestic: true, arrShare: 3.4, depShare: 4.0 },
  { iata: 'SIN', city: 'Singapore', flag: '🇸🇬', lat: 1.3644, lon: 103.9915, domestic: false, arrShare: 3.1, depShare: 3.6 },
  { iata: 'BKK', city: 'Bangkok', flag: '🇹🇭', lat: 13.69, lon: 100.7501, domestic: false, arrShare: 2.9, depShare: 3.4 },
  { iata: 'LHR', city: 'London', flag: '🇬🇧', lat: 51.47, lon: -0.4543, domestic: false, arrShare: 2.8, depShare: 2.2 },
  { iata: 'DOH', city: 'Doha', flag: '🇶🇦', lat: 25.2731, lon: 51.6081, domestic: false, arrShare: 2.4, depShare: 2.0 },
  { iata: 'KTM', city: 'Kathmandu', flag: '🇳🇵', lat: 27.6966, lon: 85.3591, domestic: false, arrShare: 2.2, depShare: 2.7 },
  { iata: 'KUL', city: 'Kuala Lumpur', flag: '🇲🇾', lat: 2.7456, lon: 101.7072, domestic: false, arrShare: 1.8, depShare: 2.2 },
  { iata: 'FRA', city: 'Frankfurt', flag: '🇩🇪', lat: 50.0379, lon: 8.5622, domestic: false, arrShare: 1.6, depShare: 1.3 },
  { iata: 'HND', city: 'Tokyo', flag: '🇯🇵', lat: 35.5494, lon: 139.7798, domestic: false, arrShare: 1.4, depShare: 1.7 },
  { iata: 'JFK', city: 'New York', flag: '🇺🇸', lat: 40.6413, lon: -73.7781, domestic: false, arrShare: 1.3, depShare: 1.0 },
  { iata: 'CDG', city: 'Paris', flag: '🇫🇷', lat: 49.0097, lon: 2.5479, domestic: false, arrShare: 1.1, depShare: 0.9 },
  { iata: 'SYD', city: 'Sydney', flag: '🇦🇺', lat: -33.9461, lon: 151.1772, domestic: false, arrShare: 0.9, depShare: 1.2 },
];

export const AIRLINE_NAMES = {
  IGO: 'IndiGo',
  AIC: 'Air India',
  AXB: 'Air India Express',
  AKJ: 'Akasa Air',
  SEJ: 'SpiceJet',
  UAE: 'Emirates',
  SIA: 'Singapore Airlines',
  QTR: 'Qatar Airways',
  BAW: 'British Airways',
  DLH: 'Lufthansa',
  THA: 'Thai Airways',
  ETD: 'Etihad Airways',
  MAS: 'Malaysia Airlines',
  HVN: 'Vietnam Airlines',
  ANA: 'ANA',
  CPA: 'Cathay Pacific',
  THY: 'Turkish Airlines',
  AFR: 'Air France',
  UAL: 'United Airlines',
  ACA: 'Air Canada',
  QFA: 'Qantas',
  KAL: 'Korean Air',
  RNA: 'Nepal Airlines',
  CES: 'China Eastern',
  CSN: 'China Southern',
};

// Typical hourly IITD corridor flyover intensity (IST 0..23)
export const TYPICAL_HOURLY_IST = [
  19, 21, 16, 8, 7, 13, 22, 27, 30, 26, 22, 19,
  19, 18, 17, 19, 21, 25, 29, 32, 34, 31, 27, 22,
];

export function buildTypicalAnalytics(horizon, recordedWindowCount, recordedAllTimeCount) {
  const days = horizon === '30d' ? 30 : horizon === '7d' ? 7 : 1;
  const dailyTotal = TYPICAL_HOURLY_IST.reduce((a, b) => a + b, 0);
  const totalFlights = dailyTotal * days;
  const arrShare = 0.72;
  const depShare = 0.28;

  const hourly = TYPICAL_HOURLY_IST.map((avg, hour) => ({
    hour,
    arrivals: Math.round(avg * arrShare),
    departures: Math.max(1, avg - Math.round(avg * arrShare)),
    total: avg,
    avgPerDay: avg,
  }));

  const makeCities = (kind) => {
    const bucket = Math.round(totalFlights * (kind === 'origin' ? arrShare : depShare));
    return TYPICAL_CITIES.map((c) => {
      const sharePct = kind === 'origin' ? c.arrShare : c.depShare;
      return {
        iata: c.iata,
        city: c.city,
        flag: c.flag,
        lat: c.lat,
        lon: c.lon,
        domestic: c.domestic,
        count: Math.max(1, Math.round((bucket * sharePct) / 100)),
        sharePct,
        avgAltM: kind === 'origin' ? 510 : 1180,
      };
    }).sort((a, b) => b.sharePct - a.sharePct);
  };

  return {
    horizon,
    dataOrigin: 'typical_pattern',
    recordedWindowCount,
    recordedAllTimeCount,
    summary: {
      flightsPerDay: dailyTotal,
      avgMinutesBetween: Number(((24 * 60) / dailyTotal).toFixed(1)),
      arrivalsSharePct: 72,
      departuresSharePct: 28,
      domesticPct: 71,
      medianArrAltM: 510,
      medianDepAltM: 1180,
      lowestAltM: 290,
      medianArrSpeedKmh: 270,
      medianDepSpeedKmh: 395,
      peakHourIst: 20,
      peakHourAvg: 34,
      quietestHourIst: 4,
      quietestHourAvg: 7,
    },
    hourly,
    topOrigins: makeCities('origin'),
    topDestinations: makeCities('dest'),
  };
}
