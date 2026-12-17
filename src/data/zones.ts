import { districtBoundsInRegion, regionBounds } from "./geography";
import { GCC_BOUNDS, GCC_WARDS } from "./chennai-gcc";
import type { RegionId } from "./regions";
import type { CityDensity, District } from "./types";

/**
 * City view data for the active region.
 *
 * Greater Chennai Corporation (Tamil Nadu) is backed by real GCC zone and ward
 * boundaries. Other districts have no published zone/ward dataset in this app,
 * so they open as their real district boundary view without invented zones.
 */
export function buildCityDensity(district: District, region: RegionId): CityDensity {
  const cacheKey = `${region}:${district.id}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  let city: CityDensity;
  if (region === "tamilnadu" && district.id === "chennai") {
    city = {
      districtId: district.id,
      name: "Greater Chennai Corporation",
      bounds: GCC_BOUNDS,
      hasWardData: true,
      wards: GCC_WARDS,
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
      hasWardData: false,
      wards: [],
    };
  }

  cache.set(cacheKey, city);
  return city;
}

const cache = new Map<string, CityDensity>();
