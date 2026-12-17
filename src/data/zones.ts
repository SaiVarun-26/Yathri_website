import { districtBoundsInRegion, regionBounds } from "./geography";
import { CHENNAI_BOUNDS, CHENNAI_LOCALITIES } from "./chennai-localities";
import type { RegionId } from "./regions";
import type { CityDensity, District } from "./types";

/**
 * City view data for the active region.
 *
 * Chennai (Tamil Nadu) is backed by real locality (neighbourhood) polygons.
 * Other districts have no published locality dataset in this app, so they open
 * as their real district boundary view without invented areas.
 */
export function buildCityDensity(district: District, region: RegionId): CityDensity {
  const cacheKey = `${region}:${district.id}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  let city: CityDensity;
  if (region === "tamilnadu" && district.id === "chennai") {
    city = {
      districtId: district.id,
      name: "Chennai",
      bounds: CHENNAI_BOUNDS,
      hasLocalityData: true,
      localities: CHENNAI_LOCALITIES,
    };
  } else {
    const b = districtBoundsInRegion(region, district.id) ?? regionBounds(region);
    const padLat = (b.north - b.south) * 0.04;
    const padLng = (b.east - b.west) * 0.04;
    city = {
      districtId: district.id,
      name: district.name,
      bounds: [
        [b.south - padLat, b.west - padLng],
        [b.north + padLat, b.east + padLng],
      ],
      hasLocalityData: false,
      localities: [],
    };
  }

  cache.set(cacheKey, city);
  return city;
}

const cache = new Map<string, CityDensity>();
