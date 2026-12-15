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
 * One anonymous aggregation zone. `name` is only populated for published
 * area-level aggregates; unnamed zones stay anonymous and are shown as `code`.
 */
export interface HeatZone {
  id: string;
  name: string | null;
  code: string;
  /** Base position, used for labels. */
  lat: number;
  lng: number;
  series: Record<PeriodId, HeatSample>;
}

export interface HeatSample extends PeriodMetrics {
  /** Normalised travel density, 0 – 1. */
  density: number;
  lat: number;
  lng: number;
}

export interface CityDensity {
  districtId: string;
  name: string;
  /** [[south, west], [north, east]] */
  bounds: [[number, number], [number, number]];
  zones: HeatZone[];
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
