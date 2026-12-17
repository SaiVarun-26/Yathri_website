import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import { REGION_DISTRICTS, type RegionDistrictInfo } from "./region-districts";
import type { RegionId } from "./regions";

/**
 * District boundaries for each supported region.
 *
 * India (Tamil Nadu, Kerala, Karnataka): Local Government Directory district
 * map drawn by NIC Bharatmaps (CC-BY-4.0).
 * Sri Lanka: OSM / geoBoundaries ADM2 (ODbL-1.0).
 *
 * Geometry is lazy-loaded per region and cached. Only the active user's region
 * is ever loaded into memory.
 */

export interface DistrictProperties {
  id: string;
  name: string;
}

export type DistrictGeometry = Polygon | MultiPolygon;
export type DistrictFeature = Feature<DistrictGeometry, DistrictProperties>;
export type DistrictCollection = FeatureCollection<DistrictGeometry, DistrictProperties>;

export interface GeoBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** District list (id, name, bounds) for one region. */
export function districtsForRegion(region: RegionId): RegionDistrictInfo[] {
  return REGION_DISTRICTS[region] ?? [];
}

/** Bounding box of the whole region. */
export function regionBounds(region: RegionId): GeoBounds {
  const list = districtsForRegion(region);
  if (list.length === 0) {
    return { south: 8.07, west: 76.23, north: 13.56, east: 80.33 };
  }
  return list.reduce<GeoBounds>(
    (acc, district) => ({
      south: Math.min(acc.south, district.bounds.south),
      west: Math.min(acc.west, district.bounds.west),
      north: Math.max(acc.north, district.bounds.north),
      east: Math.max(acc.east, district.bounds.east),
    }),
    { south: 90, west: 180, north: -90, east: -180 },
  );
}

export function districtBoundsInRegion(region: RegionId, districtId: string): GeoBounds | null {
  return districtsForRegion(region).find((district) => district.id === districtId)?.bounds ?? null;
}

const geometryCache = new Map<RegionId, DistrictFeature[]>();
const indexCache = new Map<RegionId, Map<string, DistrictFeature>>();
const pending = new Map<RegionId, Promise<DistrictFeature[]>>();

const loaders: Record<RegionId, () => Promise<{ default: unknown }>> = {
  tamilnadu: () => import("./tn-districts.json"),
  kerala: () => import("./kerala-districts.json"),
  karnataka: () => import("./karnataka-districts.json"),
  srilanka: () => import("./srilanka-districts.json"),
};

/** Loaded features for the region, or null before loadDistrictGeometry(). */
export function getDistrictFeatures(region: RegionId): DistrictFeature[] | null {
  return geometryCache.get(region) ?? null;
}

export function getDistrictFeature(region: RegionId, id: string): DistrictFeature | undefined {
  return indexCache.get(region)?.get(id);
}

/** Loads and caches one region's district boundary GeoJSON. */
export function loadDistrictGeometry(region: RegionId): Promise<DistrictFeature[]> {
  const cached = geometryCache.get(region);
  if (cached) return Promise.resolve(cached);
  let promise = pending.get(region);
  if (!promise) {
    promise = loaders[region]()
      .then((mod) => {
        const collection = mod.default as unknown as DistrictCollection;
        const features = collection.features ?? [];
        geometryCache.set(region, features);
        indexCache.set(
          region,
          new Map(features.map((feature) => [feature.properties.id, feature])),
        );
        return features;
      })
      .catch((error) => {
        pending.delete(region);
        throw error;
      });
    pending.set(region, promise);
  }
  return promise;
}

export function boundsToLatLng(bounds: GeoBounds): [[number, number], [number, number]] {
  return [
    [bounds.south, bounds.west],
    [bounds.north, bounds.east],
  ];
}

export function polygonsOf(geometry: DistrictGeometry): Position[][][] {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

export function geometryBounds(geometry: DistrictGeometry): GeoBounds {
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
  return { south, west, north, east };
}

export function featureBounds(feature: DistrictFeature): GeoBounds {
  return geometryBounds(feature.geometry);
}

/** Ray-casting test for one ring. */
export function ringContains(ring: Position[], lng: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number];
    const [xj, yj] = ring[j] as [number, number];
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Point-in-polygon test with holes. Coordinates are [lng, lat]. */
export function pointInGeometry(geometry: DistrictGeometry, lng: number, lat: number): boolean {
  for (const polygon of polygonsOf(geometry)) {
    const outer = polygon[0];
    if (!outer || !ringContains(outer, lng, lat)) continue;
    let inHole = false;
    for (let k = 1; k < polygon.length; k += 1) {
      if (ringContains(polygon[k] as Position[], lng, lat)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

/** District boundary test. */
export function pointInDistrict(feature: DistrictFeature, lng: number, lat: number): boolean {
  return pointInGeometry(feature.geometry, lng, lat);
}
