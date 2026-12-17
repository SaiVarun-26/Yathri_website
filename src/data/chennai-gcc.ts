import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { hashString, clamp } from "@/lib/utils";
import wardsRaw from "./chennai-wards.json";
import zonesRaw from "./chennai-zones.json";
import { CHENNAI_DISTRICT, speedForCongestion } from "./districts";
import { PERIODS, type PeriodId } from "./periods";
import type { PeriodMetrics, WardDensity } from "./types";

/**
 * Greater Chennai Corporation administrative boundaries.
 *
 * - Wards: 2022 GCC ward boundaries (200 wards), published by OpenCity from
 *   Greater Chennai Corporation records (ODbL-1.0).
 * - Zones: GCC zonal boundaries (15 zones), ArcGIS "Chennai GCC Boundary"
 *   feature service owned by GCC mapping cell.
 * Traffic heat now comes from anonymised trip summaries (see trips.ts), rendered
 * as a point-density heat layer clipped to these ward and zone boundaries.
 */

export interface GccZoneInfo {
  zoneId: string;
  name: string;
  wardStart: number;
  wardEnd: number;
  /** Localities listed by GCC for the zone. */
  localities: string[];
  /** Label anchor [lat, lng]. */
  labelAt: [number, number];
}

const ZONE_DEFS: Omit<GccZoneInfo, "labelAt">[] = [
  {
    zoneId: "I",
    name: "Thiruvottiyur",
    wardStart: 1,
    wardEnd: 14,
    localities: ["Thiruvottiyur", "Kaladipet", "Tollgate"],
  },
  {
    zoneId: "II",
    name: "Manali",
    wardStart: 15,
    wardEnd: 22,
    localities: ["Manali", "Chinnasekkadu", "Ennore"],
  },
  {
    zoneId: "III",
    name: "Madhavaram",
    wardStart: 23,
    wardEnd: 33,
    localities: ["Madhavaram", "Puzhal", "Red Hills", "Kodungaiyur"],
  },
  {
    zoneId: "IV",
    name: "Tondiarpet",
    wardStart: 34,
    wardEnd: 48,
    localities: ["Tondiarpet", "Washermanpet", "Korukkupet", "Old Washermanpet"],
  },
  {
    zoneId: "V",
    name: "Royapuram",
    wardStart: 49,
    wardEnd: 63,
    localities: ["Royapuram", "George Town", "Parrys", "Broadway"],
  },
  {
    zoneId: "VI",
    name: "Thiru-Vi-Ka Nagar",
    wardStart: 64,
    wardEnd: 78,
    localities: ["Perambur", "Ayanavaram", "Peravallur", "Villivakkam"],
  },
  {
    zoneId: "VII",
    name: "Ambattur",
    wardStart: 79,
    wardEnd: 93,
    localities: ["Ambattur", "Mogappair East", "Mogappair West", "Nolambur", "Korattur", "Padi", "Athipet"],
  },
  {
    zoneId: "VIII",
    name: "Anna Nagar",
    wardStart: 94,
    wardEnd: 108,
    localities: ["Anna Nagar East", "Anna Nagar West", "Shenoy Nagar", "Kilpauk", "Aminjikarai", "Arumbakkam"],
  },
  {
    zoneId: "IX",
    name: "Teynampet",
    wardStart: 109,
    wardEnd: 126,
    localities: ["T Nagar", "Nungambakkam", "Thousand Lights", "Royapettah", "Gopalapuram", "Alwarpet"],
  },
  {
    zoneId: "X",
    name: "Kodambakkam",
    wardStart: 127,
    wardEnd: 142,
    localities: ["Kodambakkam", "Vadapalani", "Saligramam", "Virugambakkam", "K K Nagar", "Ashok Nagar", "West Mambalam"],
  },
  {
    zoneId: "XI",
    name: "Valasaravakkam",
    wardStart: 143,
    wardEnd: 155,
    localities: ["Porur", "Valasaravakkam", "Ramapuram", "Nesapakkam", "Alapakkam", "Mugalivakkam", "Manapakkam"],
  },
  {
    zoneId: "XII",
    name: "Alandur",
    wardStart: 156,
    wardEnd: 167,
    localities: ["Alandur", "St Thomas Mount", "Nanganallur", "Meenambakkam", "Pazhavanthangal"],
  },
  {
    zoneId: "XIII",
    name: "Adyar",
    wardStart: 168,
    wardEnd: 180,
    localities: ["Adyar", "Besant Nagar", "Mylapore", "Mandaveli", "R A Puram", "Kotturpuram", "Guindy", "Saidapet"],
  },
  {
    zoneId: "XIV",
    name: "Perungudi",
    wardStart: 181,
    wardEnd: 191,
    localities: ["Perungudi", "Velachery", "Thoraipakkam", "Kandanchavadi", "Taramani", "Pallikaranai", "Madipakkam"],
  },
  {
    zoneId: "XV",
    name: "Sholinganallur",
    wardStart: 192,
    wardEnd: 200,
    localities: ["Sholinganallur", "Karapakkam", "Semmenchery", "Navalur", "Injambakkam", "Neelankarai", "Uthandi", "ECR", "OMR"],
  },
];

const zoneIdForWard = (ward: number): string => {
  const zone = GCC_ZONES.find((item) => ward >= item.wardStart && ward <= item.wardEnd);
  return zone ? zone.zoneId : "I";
};

/* ------------------------------------------------------------------ */
/* Boundary features                                                   */
/* ------------------------------------------------------------------ */

export type WardFeatureCollection = FeatureCollection<Polygon | MultiPolygon, { ward: number }>;
export type ZoneFeatureCollection = FeatureCollection<
  Polygon | MultiPolygon,
  { zoneId: string; name: string; wardStart: number; wardEnd: number }
>;
export const GCC_WARD_FEATURES = wardsRaw as unknown as WardFeatureCollection;
export const GCC_ZONE_FEATURES = zonesRaw as unknown as ZoneFeatureCollection;

export type Bounds = [[number, number], [number, number]];

// Label anchors sit at the real zone polygon centroid once geometry is read.
export const GCC_ZONES: GccZoneInfo[] = ZONE_DEFS.map((zone) => {
  const feature = GCC_ZONE_FEATURES.features.find(
    (item) => item.properties.zoneId === zone.zoneId,
  );
  const [lat, lng] = feature ? centroidLatLng(feature.geometry) : [13.05, 80.24];
  return { ...zone, labelAt: [Number.isFinite(lat) ? lat : 13.05, Number.isFinite(lng) ? lng : 80.24] };
});

export const GCC_ZONE_BY_ID: Map<string, GccZoneInfo> = new Map(
  GCC_ZONES.map((zone) => [zone.zoneId, zone]),
);

function polygonsOf(geometry: Polygon | MultiPolygon): number[][][][] {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function geometryBounds(geometry: Polygon | MultiPolygon): Bounds {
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
  return [
    [south, west],
    [north, east],
  ];
}

const LAT_KM = 110.574;
const LNG_KM = 111.32 * Math.cos((13.05 * Math.PI) / 180);

function ringAreaKm2(ring: number[][]): number {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j] as [number, number];
    const [x1, y1] = ring[i] as [number, number];
    area += x0 * y1 - x1 * y0;
  }
  return Math.abs(area / 2) * LAT_KM * LNG_KM;
}

function geometryAreaKm2(geometry: Polygon | MultiPolygon): number {
  return polygonsOf(geometry).reduce((sum, polygon) => sum + ringAreaKm2(polygon[0] ?? []), 0);
}

function geometryCentroid(geometry: Polygon | MultiPolygon): [number, number] {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (const polygon of polygonsOf(geometry)) {
    const ring = polygon[0] ?? [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x0, y0] = ring[j] as [number, number];
      const [x1, y1] = ring[i] as [number, number];
      const f = x0 * y1 - x1 * y0;
      area += f;
      cx += (x0 + x1) * f;
      cy += (y0 + y1) * f;
    }
  }
  if (Math.abs(area) < 1e-12) return [13.05, 80.24];
  return [cx / (6 * area), cy / (6 * area)]; // [lat?, lng?] -> kept as [lng, lat] below
}

/** Returns [lat, lng]. */
function centroidLatLng(geometry: Polygon | MultiPolygon): [number, number] {
  const raw = geometryCentroid(geometry);
  // Shoelace on GeoJSON [lng, lat] gives [lng, lat] weighted centre.
  return [raw[1], raw[0]];
}

const wardGeometryByNo = new Map<number, Polygon | MultiPolygon>();
const wardAreaByNo = new Map<number, number>();
const wardCentroidByNo = new Map<number, [number, number]>();
export const GCC_WARD_BOUNDS: Map<number, Bounds> = new Map();

for (const feature of GCC_WARD_FEATURES.features) {
  const ward = feature.properties.ward;
  wardGeometryByNo.set(ward, feature.geometry);
  wardAreaByNo.set(ward, geometryAreaKm2(feature.geometry));
  wardCentroidByNo.set(ward, centroidLatLng(feature.geometry));
  GCC_WARD_BOUNDS.set(ward, geometryBounds(feature.geometry));
}

export const GCC_ZONE_BOUNDS: Map<string, Bounds> = new Map(
  GCC_ZONE_FEATURES.features.map((feature) => [feature.properties.zoneId, geometryBounds(feature.geometry)]),
);

export const GCC_BOUNDS: Bounds = GCC_ZONE_FEATURES.features.reduce<Bounds>(
  (acc, feature) => {
    const b = geometryBounds(feature.geometry);
    return [
      [Math.min(acc[0][0], b[0][0]), Math.min(acc[0][1], b[0][1])],
      [Math.max(acc[1][0], b[1][0]), Math.max(acc[1][1], b[1][1])],
    ];
  },
  [
    [90, 180],
    [-90, -180],
  ],
);

/* ------------------------------------------------------------------ */
/* Deterministic ward and cell metrics                                 */
/* ------------------------------------------------------------------ */

export type PeriodSeries = Record<PeriodId, PeriodMetrics & { density: number }>;

const round10 = (value: number) => Math.max(0, Math.round(value / 10) * 10);

const districtPeriods = CHENNAI_DISTRICT.periods;

// Distribute district trips to wards by ward area, with a small stable wobble.
const wardWeights = new Map<number, number>();
let wardWeightTotal = 0;
for (const [ward, area] of wardAreaByNo) {
  const weight = Math.pow(area, 0.85) * (0.85 + (hashString(`gcc-ward-${ward}`) % 30) / 100);
  wardWeights.set(ward, weight);
  wardWeightTotal += weight;
}

const wardTrips = new Map<number, Record<PeriodId, number>>();
const wardCongestion = new Map<number, Record<PeriodId, number>>();
let maxWardTrips: Record<PeriodId, number> = { morning: 1, afternoon: 1, evening: 1, night: 1 };

for (const ward of GCC_WARD_FEATURES.features.map((f) => f.properties.ward)) {
  const share = (wardWeights.get(ward) ?? 0) / wardWeightTotal;
  const zoneId = zoneIdForWard(ward);
  const zoneBias = (hashString(`gcc-zone-${zoneId}`) % 15) - 7;
  const wardBias = (hashString(`gcc-ward-b-${ward}`) % 13) - 6;
  const trips = {} as Record<PeriodId, number>;
  const congestion = {} as Record<PeriodId, number>;
  for (const period of PERIODS) {
    trips[period.id] = round10(districtPeriods[period.id].trips * share);
    congestion[period.id] = Math.round(
      clamp(districtPeriods[period.id].congestion + zoneBias + wardBias, 12, 96),
    );
  }
  wardTrips.set(ward, trips);
  wardCongestion.set(ward, congestion);
  for (const period of PERIODS) {
    maxWardTrips[period.id] = Math.max(maxWardTrips[period.id], trips[period.id]);
  }
}

const wardSeries = new Map<number, PeriodSeries>();

for (const [ward, trips] of wardTrips) {
  const congestion = wardCongestion.get(ward)!;
  const series = {} as PeriodSeries;
  for (const period of PERIODS) {
    const c = congestion[period.id];
    series[period.id] = {
      trips: trips[period.id],
      congestion: c,
      avgSpeed: speedForCongestion(c),
      density: clamp(trips[period.id] / (maxWardTrips[period.id] || 1), 0.04, 1),
    };
  }
  wardSeries.set(ward, series);
}

export const GCC_WARDS: WardDensity[] = [...wardSeries.entries()]
  .sort((a, b) => a[0] - b[0])
  .map(([ward, series]) => {
    const zoneId = zoneIdForWard(ward);
    const zone = GCC_ZONE_BY_ID.get(zoneId)!;
    return { ward, zoneId, zoneName: zone.name, series };
  });

export const GCC_WARD_BY_NO: Map<number, WardDensity> = new Map(
  GCC_WARDS.map((ward) => [ward.ward, ward]),
);

export const GCC_WARD_ZONE: Map<number, string> = new Map(
  GCC_WARDS.map((ward) => [ward.ward, ward.zoneId]),
);

/* ------------------------------------------------------------------ */
/* Timeline sampling                                                   */
/* ------------------------------------------------------------------ */

function periodPair(timeline: number) {
  const normalised = ((timeline % 4) + 4) % 4;
  const index = Math.floor(normalised);
  const fraction = normalised - index;
  return {
    from: PERIODS[index].id,
    to: PERIODS[(index + 1) % 4].id,
    fraction,
  };
}

export interface SampledMetrics extends PeriodMetrics {
  density: number;
}

export function sampleSeries(series: PeriodSeries, timeline: number): SampledMetrics {
  const { from, to, fraction } = periodPair(timeline);
  const a = series[from];
  const b = series[to];
  const lerp = (x: number, y: number) => x + (y - x) * fraction;
  return {
    trips: lerp(a.trips, b.trips),
    congestion: lerp(a.congestion, b.congestion),
    avgSpeed: lerp(a.avgSpeed, b.avgSpeed),
    density: lerp(a.density, b.density),
  };
}

export function sampleWardMetrics(ward: number, timeline: number): SampledMetrics | null {
  const data = wardSeries.get(ward);
  return data ? sampleSeries(data, timeline) : null;
}


/* ------------------------------------------------------------------ */
/* Aggregates for the analytics panel                                  */
/* ------------------------------------------------------------------ */

export function wardScopeSeries(ward: number): PeriodSeries | null {
  return wardSeries.get(ward) ?? null;
}

export function zoneWards(zoneId: string): number[] {
  const zone = GCC_ZONE_BY_ID.get(zoneId);
  if (!zone) return [];
  const list: number[] = [];
  for (let ward = zone.wardStart; ward <= zone.wardEnd; ward += 1) list.push(ward);
  return list;
}

function zoneRawSeries(zoneId: string): PeriodSeries | null {
  const zone = GCC_ZONE_BY_ID.get(zoneId);
  if (!zone) return null;
  const series = {} as PeriodSeries;
  for (const period of PERIODS) {
    let trips = 0;
    let congestionWeighted = 0;
    let speedWeighted = 0;
    for (let ward = zone.wardStart; ward <= zone.wardEnd; ward += 1) {
      const sample = wardSeries.get(ward)?.[period.id];
      if (!sample) continue;
      trips += sample.trips;
      congestionWeighted += sample.congestion * sample.trips;
      speedWeighted += sample.avgSpeed * sample.trips;
    }
    series[period.id] = {
      trips,
      congestion: Math.round(congestionWeighted / (trips || 1)),
      avgSpeed: Math.round((speedWeighted / (trips || 1)) * 10) / 10,
      density: 0,
    };
  }
  return series;
}

const zoneRawCache = new Map<string, PeriodSeries | null>();

function zoneRaw(zoneId: string): PeriodSeries | null {
  if (!zoneRawCache.has(zoneId)) zoneRawCache.set(zoneId, zoneRawSeries(zoneId));
  return zoneRawCache.get(zoneId) ?? null;
}

export function zoneScopeSeries(zoneId: string): PeriodSeries | null {
  const raw = zoneRaw(zoneId);
  if (!raw) return null;
  const series = {} as PeriodSeries;
  for (const period of PERIODS) {
    const max = Math.max(
      ...GCC_ZONES.map((zone) => zoneRaw(zone.zoneId)?.[period.id].trips ?? 0),
      1,
    );
    series[period.id] = {
      ...raw[period.id],
      density: clamp(raw[period.id].trips / max, 0.04, 1),
    };
  }
  return series;
}

export function totalWardTripsToday(ward: number): number {
  const series = wardSeries.get(ward);
  if (!series) return 0;
  return PERIODS.reduce((sum, period) => sum + series[period.id].trips, 0);
}

export function totalZoneTripsToday(zoneId: string): number {
  return zoneWards(zoneId).reduce((sum, ward) => sum + totalWardTripsToday(ward), 0);
}

export function wardGeometry(ward: number): Polygon | MultiPolygon | null {
  return wardGeometryByNo.get(ward) ?? null;
}

export function wardArea(ward: number): number {
  return wardAreaByNo.get(ward) ?? 0;
}
