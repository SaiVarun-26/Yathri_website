import { hashString, clamp } from "@/lib/utils";
import { CHENNAI_AREAS, CHENNAI_BOUNDS, CHENNAI_CENTRE } from "./chennai";
import { CHENNAI_DISTRICT, DISTRICT_CENTRES, speedForCongestion } from "./districts";
import { FEATURE_BY_ID, featureBounds, pointInDistrict, type DistrictFeature } from "./geography";
import { PERIODS, type PeriodId } from "./periods";
import type { CityDensity, District, HeatSample, HeatZone } from "./types";

/** Relative travel intensity of each window; night traffic is deliberately sparse. */
const PERIOD_INTENSITY: Record<PeriodId, number> = {
  morning: 0.98,
  afternoon: 0.86,
  evening: 1,
  night: 0.52,
};

/** Areas pull towards the CBD in the morning and outwards in the evening. */
const DRIFT_STRENGTH: Record<PeriodId, number> = {
  morning: 0.0024,
  afternoon: 0.0009,
  evening: -0.0019,
  night: 0.0006,
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundTrips(value: number): number {
  return Math.max(0, Math.round(value / 10) * 10);
}

interface SampleInput {
  trips: number;
  congestion: number;
  period: PeriodId;
  periodMax: number;
  lat: number;
  lng: number;
}

function makeSample(input: SampleInput): HeatSample {
  const ratio = input.periodMax > 0 ? input.trips / input.periodMax : 0;
  const density = clamp(
    Math.pow(clamp(ratio, 0, 1), 1.3) * PERIOD_INTENSITY[input.period],
    0.04,
    1,
  );
  const congestion = Math.round(clamp(input.congestion, 8, 98));
  return {
    trips: roundTrips(input.trips),
    congestion,
    avgSpeed: speedForCongestion(congestion),
    density,
    lat: input.lat,
    lng: input.lng,
  };
}

function driftPosition(
  base: { lat: number; lng: number },
  centre: { lat: number; lng: number },
  strength: number,
  jitter: number,
): { lat: number; lng: number } {
  return {
    lat: base.lat + (centre.lat - base.lat) * strength + jitter,
    lng: base.lng + (centre.lng - base.lng) * strength + jitter * 0.8,
  };
}

/* ------------------------------------------------------------------ *
 * Chennai: authored areas plus anonymous zones clustered around them.
 * ------------------------------------------------------------------ */

function buildChennai(): CityDensity {
  const periodMax = Object.fromEntries(
    PERIODS.map((p) => [p.id, Math.max(...CHENNAI_AREAS.map((a) => a.periods[p.id].trips))]),
  ) as Record<PeriodId, number>;

  const zones: HeatZone[] = [];
  let anonymousIndex = 0;

  for (const area of CHENNAI_AREAS) {
    const named: HeatZone = {
      id: area.id,
      name: area.name,
      code: "AREA",
      lat: area.lat,
      lng: area.lng,
      series: {} as HeatZone["series"],
    };

    for (const period of PERIODS) {
      const jitter = (((hashString(`${area.id}-${period.id}`) % 7) - 3) / 10000) * 0.6;
      const position = driftPosition(
        { lat: area.lat, lng: area.lng },
        CHENNAI_CENTRE,
        DRIFT_STRENGTH[period.id] * 0.3,
        jitter,
      );
      const source = area.periods[period.id];
      named.series[period.id] = makeSample({
        trips: source.trips,
        congestion: source.congestion,
        period: period.id,
        periodMax: periodMax[period.id],
        ...position,
      });
    }
    zones.push(named);

    const rand = mulberry32(hashString(area.id));
    const satellites: HeatZone[] = [];

    for (let i = 0; i < area.satellites; i += 1) {
      const angle = (i / area.satellites) * Math.PI * 2 + rand() * 0.55;
      const distance = 0.008 + rand() * 0.019;
      const base = {
        lat: area.lat + Math.sin(angle) * distance * 0.86,
        lng: area.lng + Math.cos(angle) * distance,
      };
      const tripFactor = 0.22 + rand() * 0.6;
      const congestionOffset = rand() * 18 - 8;
      const driftJitter = rand() * 0.0014 - 0.0007;
      anonymousIndex += 1;

      const zone: HeatZone = {
        id: `${area.id}-z${i + 1}`,
        name: null,
        code: `Z-${String(anonymousIndex).padStart(2, "0")}`,
        lat: base.lat,
        lng: base.lng,
        series: {} as HeatZone["series"],
      };

      for (const period of PERIODS) {
        const source = area.periods[period.id];
        const position = driftPosition(
          base,
          CHENNAI_CENTRE,
          DRIFT_STRENGTH[period.id] * (0.9 + (i % 3) * 0.25),
          driftJitter * (period.id === "evening" ? -1 : 1),
        );
        zone.series[period.id] = makeSample({
          trips: source.trips * tripFactor,
          congestion: source.congestion + congestionOffset,
          period: period.id,
          periodMax: periodMax[period.id],
          ...position,
        });
      }

      satellites.push(zone);
    }

    zones.push(...satellites);
  }

  return {
    districtId: CHENNAI_DISTRICT.id,
    name: CHENNAI_DISTRICT.name,
    bounds: CHENNAI_BOUNDS,
    zones,
  };
}

/* ------------------------------------------------------------------ *
 * Other districts: deterministic zones inside the district outline.
 * ------------------------------------------------------------------ */

const GENERATED_ZONE_COUNT = 72;

function buildGeneratedCity(district: District): CityDensity {
  const feature = FEATURE_BY_ID.get(district.id) as DistrictFeature | undefined;
  if (!feature) {
    return { districtId: district.id, name: district.name, bounds: CHENNAI_BOUNDS, zones: [] };
  }

  const bounds = featureBounds(feature);
  const padLat = (bounds.north - bounds.south) * 0.035;
  const padLng = (bounds.east - bounds.west) * 0.035;
  const spanLat = bounds.north - bounds.south;
  const spanLng = bounds.east - bounds.west;
  const hq = DISTRICT_CENTRES[district.id] ?? {
    lat: (bounds.south + bounds.north) / 2,
    lng: (bounds.west + bounds.east) / 2,
  };
  const centre = hq;
  const maxRadius = Math.max(spanLat, spanLng) * 0.55;

  const rand = mulberry32(hashString(district.id));
  const bases: { lat: number; lng: number }[] = [];
  let attempts = 0;
  while (bases.length < GENERATED_ZONE_COUNT && attempts < 5000) {
    attempts += 1;

    // Five in six zones cluster around the headquarters town; the rest form a
    // thin rural halo so the district does not look like a single blob.
    const clustered = bases.length % 6 !== 0;
    const lat = clustered
      ? hq.lat + (rand() + rand() + rand() - 1.5) * spanLat * 0.3
      : bounds.south + rand() * spanLat;
    const lng = clustered
      ? hq.lng + (rand() + rand() + rand() - 1.5) * spanLng * 0.3
      : bounds.west + rand() * spanLng;

    if (!pointInDistrict(feature, lng, lat)) continue;
    bases.push({ lat, lng });
  }

  // Keep some spatial structure: closeness to the headquarters town weights
  // morning demand towards the core and evening demand towards the periphery.
  const weights = bases.map((base) => ({
    base,
    centrality: Math.max(
      0,
      1 - Math.hypot(base.lat - hq.lat, base.lng - hq.lng) / (maxRadius || 1),
    ),
    random: 0.3 + rand() * 0.7,
  }));

  const zones: HeatZone[] = weights.map(({ base, centrality, random }, index) => {
    const zone: HeatZone = {
      id: `${district.id}-z${index + 1}`,
      name: null,
      code: `${district.name.slice(0, 2).toUpperCase()}-${String(index + 1).padStart(2, "0")}`,
      lat: base.lat,
      lng: base.lng,
      series: {} as HeatZone["series"],
    };

    for (const period of PERIODS) {
      const bias =
        period.id === "morning"
          ? 0.58 + centrality * 0.42
          : period.id === "evening"
            ? 0.58 + (1 - centrality) * 0.42
            : period.id === "afternoon"
              ? 0.88
              : 0.5;
      const density = clamp(
        (0.12 + random * 0.75) *
          bias *
          PERIOD_INTENSITY[period.id] *
          (0.55 + Math.pow(centrality, 2.4) * 0.95),
        0.04,
        1,
      );
      const { trips, congestion } = district.periods[period.id];
      const position = driftPosition(
        base,
        centre,
        DRIFT_STRENGTH[period.id] * (0.5 + random * 0.8),
        Math.sin(index * 1.7 + period.startHour) * 0.0012,
      );

      zone.series[period.id] = {
        trips: roundTrips((density * trips) / 11),
        congestion: Math.round(clamp(congestion + (density - 0.5) * 24, 8, 98)),
        avgSpeed: speedForCongestion(congestion + (density - 0.5) * 24),
        density,
        lat: position.lat,
        lng: position.lng,
      };
    }

    return zone;
  });

  return {
    districtId: district.id,
    name: district.name,
    bounds: [
      [bounds.south - padLat, bounds.west - padLng],
      [bounds.north + padLat, bounds.east + padLng],
    ],
    zones,
  };
}

const cache = new Map<string, CityDensity>();

export function buildCityDensity(district: District): CityDensity {
  const cached = cache.get(district.id);
  if (cached) return cached;
  const city = district.id === "chennai" ? buildChennai() : buildGeneratedCity(district);
  cache.set(district.id, city);
  return city;
}

export { GENERATED_ZONE_COUNT };
