import type { Polygon, MultiPolygon, Position } from "geojson";
import { districtsForRegion } from "./districts";
import { loadDistrictGeometry, pointInGeometry } from "./geography";
import type { PeriodId } from "./periods";
import type { RegionId } from "./regions";
import type { TripSummary } from "./types";

/**
 * Deterministic sample trip summaries for the demo profile of ONE region.
 *
 * Used only when the Realtime Database has no readable heatmap data for the
 * active region (for example an offline demo). Points are sampled inside the
 * region's real polygons (Chennai localities for Tamil Nadu, district polygons
 * for other regions) and never mix data from another region.
 */
interface AreaSampler {
  districtId: string;
  districtName: string;
  localityId: string | null;
  localityName: string | null;
  geometry: Polygon | MultiPolygon;
  bbox: { south: number; west: number; north: number; east: number };
  seeds: [number, number][];
  spread: number;
}

interface WeightedArea {
  sampler: AreaSampler;
  cumulative: number;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const PERIOD_HOURS: Record<PeriodId, [number, number]> = {
  morning: [6, 10],
  afternoon: [10, 16],
  evening: [16, 20],
  night: [20, 24],
};

const MODES: [string, number][] = [
  ["Bus", 0.46],
  ["Metro", 0.24],
  ["Car", 0.13],
  ["Bike", 0.11],
  ["Walk", 0.06],
];

const TRIPS_PER_PERIOD_DAY = 260;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function bboxOf(geometry: Polygon | MultiPolygon) {
  let south = 90;
  let west = 180;
  let north = -90;
  let east = -180;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    const ring = polygon[0] ?? [];
    for (const [lng, lat] of ring as Position[]) {
      if (lat < south) south = lat;
      if (lat > north) north = lat;
      if (lng < west) west = lng;
      if (lng > east) east = lng;
    }
  }
  return { south, west, north, east };
}

function makeSampler(
  base: Pick<AreaSampler, "districtId" | "districtName" | "localityId" | "localityName" | "geometry">,
  index: number,
  seedKey: string,
): AreaSampler {
  const bbox = bboxOf(base.geometry);
  const rng = mulberry32(90210 + seedKey.length * 131 + index * 7919);
  const seeds: [number, number][] = [];
  const targetSeeds = 2 + Math.floor(rng() * 2);
  for (let attempt = 0; attempt < 400 && seeds.length < targetSeeds; attempt += 1) {
    const lng = bbox.west + rng() * (bbox.east - bbox.west);
    const lat = bbox.south + rng() * (bbox.north - bbox.south);
    if (pointInGeometry(base.geometry, lng, lat)) seeds.push([lng, lat]);
  }
  if (seeds.length === 0) {
    seeds.push([(bbox.west + bbox.east) / 2, (bbox.south + bbox.north) / 2]);
  }
  const span = Math.max(bbox.north - bbox.south, bbox.east - bbox.west, 0.004);
  return { ...base, bbox, seeds, spread: span * 0.07 };
}

function samplePoint(sampler: AreaSampler, rng: () => number): [number, number] | null {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    let lng: number;
    let lat: number;
    if (rng() < 0.86) {
      const seed = sampler.seeds[Math.floor(rng() * sampler.seeds.length)];
      const angle = rng() * Math.PI * 2;
      const radius = Math.sqrt(-2 * Math.log(1 - rng() * 0.999)) * sampler.spread;
      lng = seed[0] + Math.cos(angle) * radius;
      lat = seed[1] + Math.sin(angle) * radius;
    } else {
      lng = sampler.bbox.west + rng() * (sampler.bbox.east - sampler.bbox.west);
      lat = sampler.bbox.south + rng() * (sampler.bbox.north - sampler.bbox.south);
    }
    if (pointInGeometry(sampler.geometry, lng, lat)) return [lng, lat];
  }
  return null;
}

function normaliseWeights(weights: { sampler: AreaSampler; trips: number }[]): WeightedArea[] {
  const total = weights.reduce((sum, item) => sum + item.trips, 0) || 1;
  let acc = 0;
  return weights.map((item) => {
    acc += item.trips / total;
    return { sampler: item.sampler, cumulative: acc };
  });
}

function pickArea(weights: WeightedArea[], r: number): AreaSampler {
  let low = 0;
  let high = weights.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (weights[mid].cumulative < r) low = mid + 1;
    else high = mid;
  }
  return weights[low].sampler;
}

function pickMode(r: number): string {
  let acc = 0;
  for (const [mode, share] of MODES) {
    acc += share;
    if (r <= acc) return mode;
  }
  return "Bus";
}

const cache = new Map<RegionId, TripSummary[]>();
const pending = new Map<RegionId, Promise<TripSummary[]>>();

interface RegionAreas {
  samplers: AreaSampler[];
  periodWeights: Record<PeriodId, WeightedArea[]>;
}

async function buildRegionAreas(region: RegionId): Promise<RegionAreas> {
  const periodIds: PeriodId[] = ["morning", "afternoon", "evening", "night"];
  let samplers: AreaSampler[] = [];
  const tripWeight = new Map<string, Record<PeriodId, number>>();

  if (region === "tamilnadu") {
    const { CHENNAI_LOCALITY_FEATURES, CHENNAI_LOCALITIES } = await import("./chennai-localities");
    samplers = CHENNAI_LOCALITY_FEATURES.features.map((feature, index) =>
      makeSampler(
        {
          districtId: "chennai",
          districtName: "Chennai",
          localityId: feature.properties.id,
          localityName: feature.properties.name,
          geometry: feature.geometry,
        },
        index,
        "tamilnadu",
      ),
    );
    for (const locality of CHENNAI_LOCALITIES) {
      tripWeight.set(`locality:${locality.id}`, {
        morning: locality.series.morning.trips,
        afternoon: locality.series.afternoon.trips,
        evening: locality.series.evening.trips,
        night: locality.series.night.trips,
      });
    }
  } else {
    const features = await loadDistrictGeometry(region);
    samplers = features.map((feature, index) =>
      makeSampler(
        {
          districtId: feature.properties.id,
          districtName: feature.properties.name,
          localityId: null,
          localityName: null,
          geometry: feature.geometry,
        },
        index,
        region,
      ),
    );
    for (const district of districtsForRegion(region)) {
      tripWeight.set(`district:${district.id}`, {
        morning: district.periods.morning.trips,
        afternoon: district.periods.afternoon.trips,
        evening: district.periods.evening.trips,
        night: district.periods.night.trips,
      });
    }
  }

  const periodWeights = {} as Record<PeriodId, WeightedArea[]>;
  for (const period of periodIds) {
    periodWeights[period] = normaliseWeights(
      samplers.map((sampler) => {
        const key =
          region === "tamilnadu" ? `locality:${sampler.localityId}` : `district:${sampler.districtId}`;
        return { sampler, trips: tripWeight.get(key)?.[period] ?? 1 };
      }),
    );
  }
  return { samplers, periodWeights };
}

/** Loads (once) the deterministic demo trips for one region. */
export async function loadDemoTrips(region: RegionId, now = Date.now()): Promise<TripSummary[]> {
  const cached = cache.get(region);
  if (cached) return cached;
  let promise = pending.get(region);
  if (!promise) {
    promise = (async () => {
      const { periodWeights } = await buildRegionAreas(region);
      const rng = mulberry32(20261217 ^ hashText(region));
      const trips: TripSummary[] = [];

      const shifted = new Date(now + IST_OFFSET_MS);
      const todayStart =
        Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) -
        IST_OFFSET_MS;

      for (let dayOffset = 0; dayOffset <= 6; dayOffset += 1) {
        const dayStart = todayStart - dayOffset * DAY_MS;
        for (const period of ["morning", "afternoon", "evening", "night"] as PeriodId[]) {
          const [startHour, endHour] = PERIOD_HOURS[period];
          const weights = periodWeights[period];
          for (let n = 0; n < TRIPS_PER_PERIOD_DAY; n += 1) {
            const hour = startHour + rng() * (endHour - startHour);
            const timestamp = Math.floor(dayStart + hour * 3600_000);
            if (timestamp > now) continue; // no future trips

            const sampler = pickArea(weights, rng());
            const point = samplePoint(sampler, rng);
            if (!point) continue;
            trips.push({
              latitude: point[1],
              longitude: point[0],
              timestamp,
              mode: pickMode(rng()),
              districtId: sampler.districtId,
              districtName: sampler.districtName,
              corporation:
                region === "tamilnadu" && sampler.districtId === "chennai"
                  ? "Greater Chennai Corporation"
                  : null,
              localityId: sampler.localityId,
              localityName: sampler.localityName,
            });
          }
        }
      }
      cache.set(region, trips);
      return trips;
    })().catch((error) => {
      pending.delete(region);
      throw error;
    });
    pending.set(region, promise);
  }
  return promise;
}
