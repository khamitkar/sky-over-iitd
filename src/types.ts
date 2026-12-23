export type Horizon = '24h' | '7d' | '30d';
export type ThemeMode = 'dark' | 'light';

// Exhaustive discriminated union of what a plane near IIT Delhi is physically doing
export type FlightIntent =
  | 'landing_delhi'
  | 'takeoff_delhi'
  | 'passing_over'
  | 'on_ground';

export interface CityPoint {
  iata: string;
  city: string;
  country: string;
  flag: string;
  lat: number | null;
  lon: number | null;
}

export interface LiveAircraft {
  icao24: string;
  callsign: string;
  airlineName: string;
  aircraftDesc: string;
  lat: number;
  lon: number;
  altitudeAglM: number | null;
  speedKmh: number | null;
  trackDeg: number | null;
  verticalRateMs: number | null;
  distToIitdKm: number;
  intent: FlightIntent;
  seenPosSec: number;
  origin: CityPoint | null;
  destination: CityPoint | null;
  trail: [number, number][];
}

export interface RunwayDef {
  id: string;
  west: [number, number];
  east: [number, number];
  overIITD: boolean;
}

export interface LiveSnapshot {
  updatedAt: number;
  recordedTotal: number;
  flow: {
    mode: 'westbound_landings' | 'eastbound_takeoffs';
    landing: number;
    takeoff: number;
    passing: number;
  };
  aircraft: LiveAircraft[];
  campus: {
    center: { lat: number; lon: number; elevationM: number };
    delAirport: { lat: number; lon: number; elevationM: number };
    polygon: [number, number][];
    runways: RunwayDef[];
  };
}

export interface CityStat {
  iata: string;
  city: string;
  flag: string;
  lat: number | null;
  lon: number | null;
  domestic: boolean;
  count: number;
  sharePct: number;
  avgAltM: number;
}

export interface AnalyticsResponse {
  horizon: Horizon;
  dataOrigin: 'recorded' | 'typical_pattern';
  recordedWindowCount: number;
  recordedAllTimeCount: number;
  summary: {
    flightsPerDay: number;
    avgMinutesBetween: number | null;
    arrivalsSharePct: number;
    departuresSharePct: number;
    domesticPct: number;
    medianArrAltM: number;
    medianDepAltM: number;
    lowestAltM: number;
    medianArrSpeedKmh: number;
    medianDepSpeedKmh: number;
    peakHourIst: number;
    peakHourAvg: number;
    quietestHourIst: number;
    quietestHourAvg: number;
  };
  hourly: {
    hour: number;
    arrivals: number;
    departures: number;
    total: number;
    avgPerDay: number;
  }[];
  topOrigins: CityStat[];
  topDestinations: CityStat[];
}
