import type { PeriodId } from "./periods";

export type TransitProfileId = "metro" | "urban" | "regional";

export interface PeriodMetrics {
  trips: number;
  congestion: number;
  avgSpeed: number;
}

export interface District {
  id: string;
  name: string;
  /** Full-day trip count for the district. */
  tripsToday: number;
  /** Day-level congestion score, 0 – 100. */
  congestion: number;
  /** Day-level average travel speed in km/h. */
  avgSpeed: number;
  transitProfile: TransitProfileId;
  periods: Record<PeriodId, PeriodMetrics>;
}

/**
 * One ward aggregate for a city with published administrative boundaries.
 * Ward numbers follow the Greater Chennai Corporation delimited ward list.
 */
export interface WardDensity {
  ward: number;
  zoneId: string;
  zoneName: string;
  series: Record<PeriodId, PeriodMetrics & { density: number }>;
}

export interface CityDensity {
  districtId: string;
  name: string;
  /** [[south, west], [north, east]] */
  bounds: [[number, number], [number, number]];
  /** True when official zone and ward boundaries are available. */
  hasWardData: boolean;
  wards: WardDensity[];
}

export interface StateOverview {
  districts: District[];
  /** Epoch ms of the last aggregation run. */
  updatedAt: number;
}

export interface TransitSlice {
  mode: string;
  share: number;
}

export interface RankedArea {
  id: string;
  name: string;
  trips: number;
  congestion: number;
  anonymous: boolean;
}

/**
 * One anonymised trip summary point, as published by the mobility backend.
 * district/zone/ward are added by reverse geocoding from polygon datasets.
 */
export interface TripSummary {
  latitude: number;
  longitude: number;
  /** Epoch milliseconds. */
  timestamp: number;
  mode: string;
  districtId?: string | null;
  districtName?: string | null;
  corporation?: string | null;
  zoneId?: string | null;
  ward?: number | null;
}
