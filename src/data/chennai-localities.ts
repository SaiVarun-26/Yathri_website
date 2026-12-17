import type { FeatureCollection, Polygon } from "geojson";
import { clamp, hashString } from "@/lib/utils";
import localitiesRaw from "./chennai-localities.json";
import { CHENNAI_DISTRICT, speedForCongestion } from "./districts";
import { PERIODS, type PeriodId } from "./periods";
import type { HeatWindowId } from "./periods";
import type { LocalityDensity, PeriodMetrics } from "./types";

/**
 * Chennai locality (neighbourhood) boundaries.
 *
 * Geometry source: OpenStreetMap place nodes (place=suburb /
 * neighbourhood / town) tessellated into Voronoi cells and clipped to the
 * OpenStreetMap Chennai Metropolitan Area boundary (relation 15027366,
 * ODbL-1.0). Each polygon carries one locality name. No ward boundaries are
 * used in the UI.
 */

export type LocalityProperties = { id: string; name: string };
export type LocalityFeature = {
  type: "Feature";
  properties: LocalityProperties;
  geometry: Polygon;
};
export type LocalityFeatureCollection = FeatureCollection<Polygon, LocalityProperties>;
export type Bounds = [[number, number], [number, number]];

export const CHENNAI_LOCALITY_FEATURES = localitiesRaw as unknown as LocalityFeatureCollection;

export type PeriodSeries = Record<PeriodId, PeriodMetrics & { density: number }>;

function polygonsOf(geometry: Polygon): number[][][][] {
  return [geometry.coordinates];
}

function geometryBounds(geometry: Polygon): Bounds {
  let south = 90;
  let west = 180;
  let north = -90;
  let east = -180;
  for (const polygon of polygonsOf(geometry)) {
    for (const [lng, lat] of polygon[0] ?? []) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lng);
      east = Math.max(east, lng);
    }
  }
  return [
    [south, west],
    [north, east],
  ];
}

const LAT_KM = 110.574;
const LNG_KM = 111.32 * Math.cos((13.05 * Math.PI) / 180);

function ringAreaKm2(ring: number[][]): number {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j] as [number, number];
    const [x1, y1] = ring[i] as [number, number];
    area += x0 * y1 - x1 * y0;
  }
  return Math.abs(area / 2) * LAT_KM * LNG_KM;
}

function geometryAreaKm2(geometry: Polygon): number {
  return polygonsOf(geometry).reduce((sum, polygon) => sum + ringAreaKm2(polygon[0] ?? []), 0);
}

const localityFeatureById = new Map<string, LocalityFeature>();
const localityAreaById = new Map<string, number>();

export const CHENNAI_LOCALITY_BOUNDS: Map<string, Bounds> = new Map();

for (const feature of CHENNAI_LOCALITY_FEATURES.features) {
  const id = feature.properties.id;
  localityFeatureById.set(id, feature as unknown as LocalityFeature);
  localityAreaById.set(id, geometryAreaKm2(feature.geometry));
  CHENNAI_LOCALITY_BOUNDS.set(id, geometryBounds(feature.geometry));
}

export const CHENNAI_BOUNDS: Bounds = CHENNAI_LOCALITY_FEATURES.features.reduce<Bounds>(
  (acc, feature) => {
    const b = geometryBounds(feature.geometry);
    return [
      [Math.min(acc[0][0], b[0][0]), Math.min(acc[0][1], b[0][1])],
      [Math.max(acc[1][0], b[1][0]), Math.max(acc[1][1], b[1][1])],
    ];
  },
  [
    [90, 180],
    [-90, -180],
  ],
);

export function localityFeature(id: string): LocalityFeature | null {
  return localityFeatureById.get(id) ?? null;
}

/* ------------------------------------------------------------------ */
/* Deterministic locality metrics (same method as the old ward model)  */
/* ------------------------------------------------------------------ */

export const localitySeriesById = new Map<string, PeriodSeries>();

const round10 = (value: number) => Math.max(0, Math.round(value / 10) * 10);
const districtPeriods = CHENNAI_DISTRICT.periods;

const localityWeights = new Map<string, number>();
let localityWeightTotal = 0;
for (const [id, area] of localityAreaById) {
  const weight = Math.pow(area, 0.85) * (0.85 + (hashString(`chennai-locality-${id}`) % 30) / 100);
  localityWeights.set(id, weight);
  localityWeightTotal += weight;
}

const localityTrips = new Map<string, Record<PeriodId, number>>();
const localityCongestion = new Map<string, Record<PeriodId, number>>();
const maxLocalityTrips: Record<PeriodId, number> = { morning: 1, afternoon: 1, evening: 1, night: 1 };

for (const feature of CHENNAI_LOCALITY_FEATURES.features) {
  const id = feature.properties.id;
  const share = (localityWeights.get(id) ?? 0) / localityWeightTotal;
  const bias = (hashString(`chennai-locality-b-${id}`) % 13) - 6;
  const trips = {} as Record<PeriodId, number>;
  const congestion = {} as Record<PeriodId, number>;
  for (const period of PERIODS) {
    trips[period.id] = round10(districtPeriods[period.id].trips * share);
    congestion[period.id] = Math.round(
      clamp(districtPeriods[period.id].congestion + bias, 12, 96),
    );
  }
  localityTrips.set(id, trips);
  localityCongestion.set(id, congestion);
  for (const period of PERIODS) {
    maxLocalityTrips[period.id] = Math.max(maxLocalityTrips[period.id], trips[period.id]);
  }
}

for (const [id, trips] of localityTrips) {
  const congestion = localityCongestion.get(id)!;
  const series = {} as PeriodSeries;
  for (const period of PERIODS) {
    const c = congestion[period.id];
    series[period.id] = {
      trips: trips[period.id],
      congestion: c,
      avgSpeed: speedForCongestion(c),
      density: clamp(trips[period.id] / (maxLocalityTrips[period.id] || 1), 0.04, 1),
    };
  }
  localitySeriesById.set(id, series);
}

export const CHENNAI_LOCALITIES: LocalityDensity[] = CHENNAI_LOCALITY_FEATURES.features
  .map((feature) => ({
    id: feature.properties.id,
    name: feature.properties.name,
    series: localitySeriesById.get(feature.properties.id)!,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const CHENNAI_LOCALITY_BY_ID: Map<string, LocalityDensity> = new Map(
  CHENNAI_LOCALITIES.map((locality) => [locality.id, locality]),
);

export function localityScopeSeries(id: string): PeriodSeries | null {
  return localitySeriesById.get(id) ?? null;
}

export function totalLocalityTripsToday(id: string): number {
  const series = localitySeriesById.get(id);
  if (!series) return 0;
  return PERIODS.reduce((sum, period) => sum + series[period.id].trips, 0);
}

export interface LocalityDayStats {
  tripsToday: number;
  congestion: number;
  avgSpeed: number;
}

/** Day-level totals for the locality popup. */
export function localityDayStats(id: string): LocalityDayStats | null {
  const series = localitySeriesById.get(id);
  if (!series) return null;
  let tripsToday = 0;
  let congestionWeighted = 0;
  let speedWeighted = 0;
  for (const period of PERIODS) {
    const sample = series[period.id];
    tripsToday += sample.trips;
    congestionWeighted += sample.congestion * sample.trips;
    speedWeighted += sample.avgSpeed * sample.trips;
  }
  return {
    tripsToday,
    congestion: Math.round(congestionWeighted / (tripsToday || 1)),
    avgSpeed: Math.round((speedWeighted / (tripsToday || 1)) * 10) / 10,
  };
}

/**
 * Heat density (0 – 1) for every locality in one time window.
 * The whole polygon of a locality receives one value; the value is the sum of
 * all trips in that locality divided by the busiest locality in the window.
 */
const heatCache = new Map<HeatWindowId, Map<string, number>>();

export function localityHeatByWindow(windowId: HeatWindowId): Map<string, number> {
  const cached = heatCache.get(windowId);
  if (cached) return cached;
  const raw = new Map<string, number>();
  let max = 1;
  for (const [id, series] of localitySeriesById) {
    let value: number;
    if (windowId === "last24h" || windowId === "last7d") {
      value = PERIODS.reduce((sum, period) => sum + series[period.id].trips, 0);
    } else {
      value = series[windowId].trips;
    }
    raw.set(id, value);
    if (value > max) max = value;
  }
  const result = new Map<string, number>();
  for (const [id, value] of raw) {
    result.set(id, clamp(value / max, 0.04, 1));
  }
  heatCache.set(windowId, result);
  return result;
}
