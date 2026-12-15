import type { Feature, FeatureCollection, MultiPolygon, Position } from "geojson";
import raw from "./tn-districts.json";

export interface DistrictProperties {
  id: string;
  name: string;
}

export type DistrictFeature = Feature<MultiPolygon, DistrictProperties>;

const collection = raw as unknown as FeatureCollection<MultiPolygon, DistrictProperties>;

export const DISTRICT_GEOJSON = collection;
export const DISTRICT_FEATURES = collection.features;

export const FEATURE_BY_ID: Map<string, DistrictFeature> = new Map(
  DISTRICT_FEATURES.map((feature) => [feature.properties.id, feature]),
);

export interface GeoBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export function featureBounds(feature: DistrictFeature): GeoBounds {
  let south = 90;
  let west = 180;
  let north = -90;
  let east = -180;
  for (const polygon of feature.geometry.coordinates) {
    for (const [lng, lat] of polygon[0] ?? []) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lng);
      east = Math.max(east, lng);
    }
  }
  return { south, west, north, east };
}

export function boundsToLatLng(bounds: GeoBounds): [[number, number], [number, number]] {
  return [
    [bounds.south, bounds.west],
    [bounds.north, bounds.east],
  ];
}

export const TN_BOUNDS: GeoBounds = DISTRICT_FEATURES.reduce<GeoBounds>(
  (acc, feature) => {
    const b = featureBounds(feature);
    return {
      south: Math.min(acc.south, b.south),
      west: Math.min(acc.west, b.west),
      north: Math.max(acc.north, b.north),
      east: Math.max(acc.east, b.east),
    };
  },
  { south: 90, west: 180, north: -90, east: -180 },
);

function ringContains(ring: Position[], lng: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number];
    const [xj, yj] = ring[j] as [number, number];
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** District outline test, used to keep generated zones on land. */
export function pointInDistrict(feature: DistrictFeature, lng: number, lat: number): boolean {
  return feature.geometry.coordinates.some((polygon) => {
    const outer = polygon[0];
    return outer ? ringContains(outer, lng, lat) : false;
  });
}
