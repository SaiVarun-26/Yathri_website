import type { Polygon, MultiPolygon } from "geojson";
import { getDistrictFeatures, pointInGeometry, polygonsOf, type DistrictFeature } from "./geography";
import { regionName, type RegionId } from "./regions";
import { GCC_WARD_FEATURES, GCC_WARD_ZONE, GCC_ZONE_BY_ID } from "./chennai-gcc";

/**
 * Reverse geocoding from the polygon datasets of the active region.
 *
 * A GPS point is resolved by point-in-polygon tests:
 *   Region (state/country) -> District
 *   -> Corporation / GCC zone / GCC ward (Greater Chennai Corporation only).
 * No district, zone or ward is assigned by hand, and only the active region's
 * geometry is consulted.
 */

export interface GeoLocation {
  state: string;
  districtId: string | null;
  districtName: string | null;
  corporation: string | null;
  zoneId: string | null;
  zoneName: string | null;
  ward: number | null;
}

interface BBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface IndexedDistrict {
  feature: DistrictFeature;
  bbox: BBox;
}

interface IndexedWard {
  ward: number;
  geometry: Polygon | MultiPolygon;
  bbox: BBox;
}

function bboxOfGeometry(geometry: Polygon | MultiPolygon): BBox {
  let south = 90;
  let west = 180;
  let north = -90;
  let east = -180;
  for (const polygon of polygonsOf(geometry)) {
    for (const [lng, lat] of polygon[0] ?? []) {
      if (lat < south) south = lat;
      if (lat > north) north = lat;
      if (lng < west) west = lng;
      if (lng > east) east = lng;
    }
  }
  return { south, west, north, east };
}

const inBBox = (bbox: BBox, lng: number, lat: number) =>
  lat >= bbox.south && lat <= bbox.north && lng >= bbox.west && lng <= bbox.east;

const districtIndexes = new Map<RegionId, { features: DistrictFeature[]; entries: IndexedDistrict[] }>();

function getDistrictIndex(region: RegionId): IndexedDistrict[] {
  const features = getDistrictFeatures(region);
  if (!features) return districtIndexes.get(region)?.entries ?? [];
  const cached = districtIndexes.get(region);
  if (cached && cached.features === features) return cached.entries;
  // Smaller districts first so dense wards resolve quickly.
  const entries = features
    .map((feature) => ({ feature, bbox: bboxOfGeometry(feature.geometry) }))
    .sort(
      (a, b) =>
        (a.bbox.north - a.bbox.south) * (a.bbox.east - a.bbox.west) -
        (b.bbox.north - b.bbox.south) * (b.bbox.east - b.bbox.west),
    );
  districtIndexes.set(region, { features, entries });
  return entries;
}

// GCC wards are static, so index them once (Tamil Nadu only).
let wardIndex: IndexedWard[] | null = null;

function getWardIndex(): IndexedWard[] {
  if (!wardIndex) {
    wardIndex = GCC_WARD_FEATURES.features.map((feature) => ({
      ward: feature.properties.ward,
      geometry: feature.geometry,
      bbox: bboxOfGeometry(feature.geometry),
    }));
  }
  return wardIndex;
}

function findWard(lng: number, lat: number): number | null {
  for (const entry of getWardIndex()) {
    if (!inBBox(entry.bbox, lng, lat)) continue;
    if (pointInGeometry(entry.geometry, lng, lat)) return entry.ward;
  }
  return null;
}

function findDistrict(region: RegionId, lng: number, lat: number): DistrictFeature | null {
  for (const entry of getDistrictIndex(region)) {
    if (!inBBox(entry.bbox, lng, lat)) continue;
    if (pointInGeometry(entry.feature.geometry, lng, lat)) return entry.feature;
  }
  return null;
}

/**
 * Resolve a coordinate inside the active region to its administrative units.
 * Requires the region's district geometry to be loaded.
 */
export function reverseGeocode(region: RegionId, lat: number, lng: number): GeoLocation {
  const empty: GeoLocation = {
    state: regionName(region),
    districtId: null,
    districtName: null,
    corporation: null,
    zoneId: null,
    zoneName: null,
    ward: null,
  };
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return empty;

  const district = findDistrict(region, lng, lat);
  const districtId = district?.properties.id ?? null;
  const districtName = district?.properties.name ?? null;

  if (region !== "tamilnadu" || districtId !== "chennai") {
    return {
      ...empty,
      districtId,
      districtName,
    };
  }

  const ward = findWard(lng, lat);
  const zoneId = ward !== null ? (GCC_WARD_ZONE.get(ward) ?? null) : null;
  const zoneName = zoneId ? (GCC_ZONE_BY_ID.get(zoneId)?.name ?? null) : null;

  return {
    ...empty,
    districtId,
    districtName,
    corporation: "Greater Chennai Corporation",
    zoneId,
    zoneName,
    ward,
  };
}

/** True when the point falls inside the Greater Chennai Corporation wards. */
export function isInGccWard(lat: number, lng: number): boolean {
  return findWard(lng, lat) !== null;
}
