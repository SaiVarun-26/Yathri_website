import type { MultiPolygon, Polygon } from "geojson";
import {
  CHENNAI_LOCALITY_FEATURES,
  localityDayStats,
  localitySeriesById,
} from "./chennai-localities";
import {
  geometryBounds,
  polygonsOf,
  type DistrictFeature,
  type DistrictGeometry,
} from "./geography";
import type { HeatWindowId } from "./periods";
import { buildHeatPoints } from "./trips";
import type { District, TripSummary } from "./types";

/**
 * One circular hotspot. Every locality (or district, when no locality dataset
 * exists) gets exactly one hotspot centred on its polygon centroid.
 */
export interface Hotspot {
  id: string;
  name: string;
  kind: "locality" | "district";
  /** [lat, lng] of the area centroid. */
  lat: number;
  lng: number;
  /** 0 – 1 traffic amount relative to the busiest area in the view. */
  intensity: number;
  /** Congestion score, 0 – 100. */
  trafficScore: number;
  tripsToday: number;
  /** Average speed in km/h. */
  avgSpeed: number;
}

/** Area centroid (largest ring) of a polygon geometry, as [lat, lng]. */
function centroidOf(geometry: Polygon | MultiPolygon | DistrictGeometry): [number, number] {
  let best: [number, number] | null = null;
  let bestArea = -1;

  for (const polygon of polygonsOf(geometry)) {
    const ring = polygon[0];
    if (!ring || ring.length < 3) continue;
    let twice = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i += 1) {
      const [x1, y1] = ring[j] as [number, number];
      const [x2, y2] = ring[i] as [number, number];
      const f = x1 * y2 - x2 * y1;
      twice += f;
      cx += (x1 + x2) * f;
      cy += (y1 + y2) * f;
    }
    const area = Math.abs(twice) / 2;
    if (area > bestArea && Math.abs(twice) > 1e-12) {
      bestArea = area;
      best = [cy / (3 * twice), cx / (3 * twice)];
    }
  }

  if (best) return best;
  const b = geometryBounds(geometry);
  return [(b.south + b.north) / 2, (b.west + b.east) / 2];
}

function clampTo(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Maps congestion scores of one view onto 0.08 – 1.
 * The most congested area is 1 (Extreme); the calmest is 0.08 (Very Low).
 */
function scoreNormaliser(scores: number[]): (score: number) => number {
  let min = Infinity;
  let max = -Infinity;
  for (const score of scores) {
    if (score < min) min = score;
    if (score > max) max = score;
  }
  const span = max - min;
  if (!Number.isFinite(span) || span <= 0) return () => 0.5;
  return (score) => clampTo(0.08 + 0.92 * ((score - min) / span), 0.08, 1);
}

function isSummaryWindow(windowId: HeatWindowId): windowId is "last24h" | "last7d" {
  return windowId === "last24h" || windowId === "last7d";
}

/** Locality centroids are cached once; they never change. */
const localityCentroids = new Map<string, [number, number]>();
for (const feature of CHENNAI_LOCALITY_FEATURES.features) {
  localityCentroids.set(feature.properties.id, centroidOf(feature.geometry));
}

const localityCache = new Map<HeatWindowId, Hotspot[]>();

/**
 * Chennai hotspots: ONE circular hotspot per locality, centred on the locality
 * centroid. All traffic in the locality is aggregated into its series; the
 * window's traffic score (congestion) sets radius, opacity, and colour, so
 * heavily congested localities are larger and darker.
 */
export function buildLocalityHotspots(windowId: HeatWindowId): Hotspot[] {
  const cached = localityCache.get(windowId);
  if (cached) return cached;

  const summary = isSummaryWindow(windowId);
  const rows: { feature: (typeof CHENNAI_LOCALITY_FEATURES.features)[number]; trafficScore: number }[] =
    [];

  for (const feature of CHENNAI_LOCALITY_FEATURES.features) {
    const id = feature.properties.id;
    const series = localitySeriesById.get(id);
    const day = localityDayStats(id);
    if (!series || !day) continue;
    rows.push({
      feature,
      trafficScore: summary ? day.congestion : series[windowId].congestion,
    });
  }

  const normalise = scoreNormaliser(rows.map((row) => row.trafficScore));
  const hotspots: Hotspot[] = [];

  for (const { feature, trafficScore } of rows) {
    const id = feature.properties.id;
    const centre = localityCentroids.get(id);
    const series = localitySeriesById.get(id);
    const day = localityDayStats(id);
    if (!centre || !series || !day) continue;

    const sample = summary ? null : series[windowId];
    hotspots.push({
      id,
      name: feature.properties.name,
      kind: "locality",
      lat: centre[0],
      lng: centre[1],
      intensity: normalise(trafficScore),
      trafficScore,
      tripsToday: day.tripsToday,
      avgSpeed: summary ? day.avgSpeed : sample!.avgSpeed,
    });
  }

  localityCache.set(windowId, hotspots);
  return hotspots;
}

interface DistrictMetrics {
  trips: number;
  congestion: number;
  avgSpeed: number;
}

function districtWindowMetrics(district: District, windowId: HeatWindowId): DistrictMetrics {
  if (isSummaryWindow(windowId)) {
    return {
      trips: district.tripsToday,
      congestion: district.congestion,
      avgSpeed: district.avgSpeed,
    };
  }
  return district.periods[windowId];
}

/**
 * State hotspots: ONE circular hotspot per district, at the district centroid.
 * The district traffic score sets radius, opacity, and colour.
 */
export function buildStateHotspots(
  features: DistrictFeature[],
  districts: District[],
  windowId: HeatWindowId,
): Hotspot[] {
  const byId = new Map(districts.map((district) => [district.id, district]));
  const rows: { feature: DistrictFeature; district: District; metrics: DistrictMetrics }[] = [];

  for (const feature of features) {
    const district = byId.get(feature.properties.id);
    if (!district) continue;
    const metrics = districtWindowMetrics(district, windowId);
    if (metrics.trips <= 0) continue;
    rows.push({ feature, district, metrics });
  }

  const normalise = scoreNormaliser(rows.map((row) => row.metrics.congestion));
  const hotspots: Hotspot[] = [];
  for (const { feature, district, metrics } of rows) {
    const centre = centroidOf(feature.geometry);
    hotspots.push({
      id: district.id,
      name: district.name,
      kind: "district",
      lat: centre[0],
      lng: centre[1],
      intensity: normalise(metrics.congestion),
      trafficScore: metrics.congestion,
      tripsToday: district.tripsToday,
      avgSpeed: metrics.avgSpeed,
    });
  }
  return hotspots;
}

/**
 * District without a locality dataset: one hotspot for the whole district.
 * Trips in the window are aggregated into a single centre; when no trips are
 * loaded, the district centroid is used.
 */
export function buildDistrictHotspots(
  districts: District[],
  districtId: string,
  trips: TripSummary[],
  windowId: HeatWindowId,
  feature: DistrictFeature,
): Hotspot[] {
  const district = districts.find((item) => item.id === districtId);
  if (!district) return [];

  const tripPoints = buildHeatPoints(trips, windowId, districtId);
  const metrics = districtWindowMetrics(district, windowId);
  if (metrics.trips <= 0 && tripPoints.length === 0) return [];

  const normalise = scoreNormaliser(
    districts
      .map((item) => districtWindowMetrics(item, windowId))
      .filter((item) => item.trips > 0)
      .map((item) => item.congestion),
  );

  let centre = centroidOf(feature.geometry);
  if (tripPoints.length > 0) {
    let lat = 0;
    let lng = 0;
    for (const point of tripPoints) {
      lat += point[0];
      lng += point[1];
    }
    centre = [lat / tripPoints.length, lng / tripPoints.length];
  }

  return [
    {
      id: district.id,
      name: district.name,
      kind: "district",
      lat: centre[0],
      lng: centre[1],
      intensity: normalise(metrics.congestion),
      trafficScore: metrics.congestion,
      tripsToday: district.tripsToday,
      avgSpeed: metrics.avgSpeed,
    },
  ];
}
