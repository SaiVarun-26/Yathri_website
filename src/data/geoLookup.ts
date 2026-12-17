import type { Polygon, MultiPolygon } from "geojson";
import { getDistrictFeatures, pointInGeometry, polygonsOf, type DistrictFeature } from "./geography";
import { regionName, type RegionId } from "./regions";
import { CHENNAI_LOCALITY_FEATURES } from "./chennai-localities";

/**
 * Reverse geocoding from the polygon datasets of the active region.
 *
 * A GPS point is resolved by point-in-polygon tests:
 *   Region (state/country) -> District -> Chennai locality.
 * No district or locality is assigned by hand, and only the active region's
 * geometry is consulted.
 */

export interface GeoLocation {
  state: string;
  districtId: string | null;
  districtName: string | null;
  corporation: string | null;
  localityId: string | null;
  localityName: string | null;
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

interface IndexedLocality {
  id: string;
  name: string;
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

// Chennai localities are static, so index them once (Tamil Nadu only).
let localityIndex: IndexedLocality[] | null = null;

function getLocalityIndex(): IndexedLocality[] {
  if (!localityIndex) {
    localityIndex = CHENNAI_LOCALITY_FEATURES.features.map((feature) => ({
      id: feature.properties.id,
      name: feature.properties.name,
      geometry: feature.geometry,
      bbox: bboxOfGeometry(feature.geometry),
    }));
  }
  return localityIndex;
}

function findLocality(lng: number, lat: number): IndexedLocality | null {
  for (const entry of getLocalityIndex()) {
    if (!inBBox(entry.bbox, lng, lat)) continue;
    if (pointInGeometry(entry.geometry, lng, lat)) return entry;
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
    localityId: null,
    localityName: null,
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

  const locality = findLocality(lng, lat);

  return {
    ...empty,
    districtId,
    districtName,
    corporation: "Greater Chennai Corporation",
    localityId: locality?.id ?? null,
    localityName: locality?.name ?? null,
  };
}
