import type { MultiPolygon, Polygon } from "geojson";
import { hashString } from "@/lib/utils";
import { CHENNAI_LOCALITY_FEATURES, localityHeatByWindow } from "./chennai-localities";
import {
  geometryBounds,
  polygonsOf,
  type DistrictFeature,
  type DistrictGeometry,
} from "./geography";
import type { HeatWindowId } from "./periods";
import { buildHeatPoints } from "./trips";
import type { District, TripSummary } from "./types";

/** [lat, lng, weight] — weight drives hotspot intensity. */
export type HeatPoint = [number, number, number];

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

const localityCentroids = new Map<string, [number, number]>();
for (const feature of CHENNAI_LOCALITY_FEATURES.features) {
  localityCentroids.set(feature.properties.id, centroidOf(feature.geometry));
}

const localityCache = new Map<HeatWindowId, HeatPoint[]>();

/**
 * Circular hotspots for Chennai, one Gaussian spot per locality.
 * Spot intensity comes from that locality's trip density in the time window.
 */
export function buildLocalityHotspots(windowId: HeatWindowId): HeatPoint[] {
  const cached = localityCache.get(windowId);
  if (cached) return cached;

  const heat = localityHeatByWindow(windowId);
  const points: HeatPoint[] = [];
  for (const feature of CHENNAI_LOCALITY_FEATURES.features) {
    const id = feature.properties.id;
    const centre = localityCentroids.get(id);
    if (!centre) continue;
    const density = heat.get(id) ?? 0;
    points.push([centre[0], centre[1], 0.24 + 0.76 * density]);
  }
  localityCache.set(windowId, points);
  return points;
}

function districtWindowTrips(district: District, windowId: HeatWindowId): number {
  if (windowId === "last24h" || windowId === "last7d") return district.tripsToday;
  return district.periods[windowId].trips;
}

function clampTo(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Circular hotspots for the whole state, built from district trip density.
 * Each district gets one main spot plus two softer neighbouring spots so the
 * glows blend organically.
 */
export function buildStateHotspots(
  features: DistrictFeature[],
  districts: District[],
  windowId: HeatWindowId,
): HeatPoint[] {
  const byId = new Map(districts.map((district) => [district.id, district]));
  const rows: { feature: DistrictFeature; trips: number }[] = [];
  let max = 1;

  for (const feature of features) {
    const district = byId.get(feature.properties.id);
    if (!district) continue;
    const trips = districtWindowTrips(district, windowId);
    if (trips > max) max = trips;
    rows.push({ feature, trips });
  }

  const points: HeatPoint[] = [];
  for (const { feature, trips } of rows) {
    const weight = 0.2 + 0.8 * (trips / max);
    const centre = centroidOf(feature.geometry);
    const b = geometryBounds(feature.geometry);
    const spanLat = (b.north - b.south) * 0.16;
    const spanLng = (b.east - b.west) * 0.16;
    const seed = hashString(feature.properties.id);
    const a1 = ((seed % 360) * Math.PI) / 180;
    const a2 = (((seed >> 4) % 360) * Math.PI) / 180;

    points.push([centre[0], centre[1], weight]);
    points.push([
      clampTo(centre[0] + Math.sin(a1) * spanLat, b.south, b.north),
      clampTo(centre[1] + Math.cos(a1) * spanLng, b.west, b.east),
      weight * 0.62,
    ]);
    points.push([
      clampTo(centre[0] + Math.sin(a2) * spanLat * 0.8, b.south, b.north),
      clampTo(centre[1] + Math.cos(a2) * spanLng * 0.8, b.west, b.east),
      weight * 0.5,
    ]);
  }
  return points;
}

/**
 * Hotspots for a district without a locality dataset.
 * Uses trip-density points, with a centroid fallback when no trips are loaded.
 */
export function buildDistrictHotspots(
  trips: TripSummary[],
  windowId: HeatWindowId,
  districtId: string,
  feature: DistrictFeature,
): { points: HeatPoint[]; max: number } {
  const tripPoints = buildHeatPoints(trips, windowId, districtId) as HeatPoint[];
  if (tripPoints.length > 0) {
    return { points: tripPoints, max: 24 };
  }
  const centre = centroidOf(feature.geometry);
  return {
    points: [[centre[0], centre[1], 16]],
    max: 24,
  };
}
