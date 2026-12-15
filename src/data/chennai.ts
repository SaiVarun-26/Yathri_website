import type { PeriodId } from "./periods";

export interface AreaSeed {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** Number of anonymous aggregation zones generated around the area. */
  satellites: number;
  periods: Record<PeriodId, { trips: number; congestion: number }>;
}

/**
 * Area-level aggregates for Chennai, the fully instrumented city.
 * Mirrors `/cities/chennai/zones/{zoneId}` in the mobility database.
 */
export const CHENNAI_AREAS: AreaSeed[] = [
  {
    id: "t-nagar",
    name: "T Nagar",
    lat: 13.0418,
    lng: 80.2341,
    satellites: 11,
    periods: {
      morning: { trips: 48200, congestion: 74 },
      afternoon: { trips: 54600, congestion: 78 },
      evening: { trips: 71900, congestion: 92 },
      night: { trips: 22400, congestion: 41 },
    },
  },
  {
    id: "anna-salai",
    name: "Anna Salai",
    lat: 13.0607,
    lng: 80.275,
    satellites: 10,
    periods: {
      morning: { trips: 44100, congestion: 86 },
      afternoon: { trips: 38400, congestion: 74 },
      evening: { trips: 43600, congestion: 84 },
      night: { trips: 16200, congestion: 47 },
    },
  },
  {
    id: "guindy",
    name: "Guindy",
    lat: 13.0067,
    lng: 80.2206,
    satellites: 10,
    periods: {
      morning: { trips: 39800, congestion: 82 },
      afternoon: { trips: 33200, congestion: 70 },
      evening: { trips: 36900, congestion: 76 },
      night: { trips: 12600, congestion: 44 },
    },
  },
  {
    id: "omr",
    name: "OMR",
    lat: 12.939,
    lng: 80.2337,
    satellites: 10,
    periods: {
      morning: { trips: 38900, congestion: 77 },
      afternoon: { trips: 30500, congestion: 61 },
      evening: { trips: 33100, congestion: 69 },
      night: { trips: 8900, congestion: 28 },
    },
  },
  {
    id: "tambaram",
    name: "Tambaram",
    lat: 12.9249,
    lng: 80.1,
    satellites: 9,
    periods: {
      morning: { trips: 36400, congestion: 79 },
      afternoon: { trips: 26800, congestion: 64 },
      evening: { trips: 34700, congestion: 75 },
      night: { trips: 13900, congestion: 35 },
    },
  },
  {
    id: "central",
    name: "Central",
    lat: 13.0827,
    lng: 80.2757,
    satellites: 9,
    periods: {
      morning: { trips: 34200, congestion: 83 },
      afternoon: { trips: 30800, congestion: 72 },
      evening: { trips: 32600, congestion: 78 },
      night: { trips: 15100, congestion: 49 },
    },
  },
  {
    id: "porur",
    name: "Porur",
    lat: 13.0359,
    lng: 80.1568,
    satellites: 9,
    periods: {
      morning: { trips: 33800, congestion: 71 },
      afternoon: { trips: 27100, congestion: 58 },
      evening: { trips: 31400, congestion: 66 },
      night: { trips: 9700, congestion: 31 },
    },
  },
  {
    id: "velachery",
    name: "Velachery",
    lat: 12.9791,
    lng: 80.221,
    satellites: 9,
    periods: {
      morning: { trips: 31700, congestion: 68 },
      afternoon: { trips: 28900, congestion: 62 },
      evening: { trips: 42300, congestion: 81 },
      night: { trips: 14100, congestion: 38 },
    },
  },
  {
    id: "anna-nagar",
    name: "Anna Nagar",
    lat: 13.085,
    lng: 80.2101,
    satellites: 9,
    periods: {
      morning: { trips: 29600, congestion: 62 },
      afternoon: { trips: 22400, congestion: 54 },
      evening: { trips: 38800, congestion: 74 },
      night: { trips: 15300, congestion: 33 },
    },
  },
  {
    id: "adyar",
    name: "Adyar",
    lat: 13.0067,
    lng: 80.257,
    satellites: 8,
    periods: {
      morning: { trips: 24900, congestion: 58 },
      afternoon: { trips: 21600, congestion: 50 },
      evening: { trips: 30200, congestion: 67 },
      night: { trips: 10800, congestion: 29 },
    },
  },
  {
    id: "egmore",
    name: "Egmore",
    lat: 13.0732,
    lng: 80.2609,
    satellites: 8,
    periods: {
      morning: { trips: 28700, congestion: 72 },
      afternoon: { trips: 24300, congestion: 61 },
      evening: { trips: 26900, congestion: 68 },
      night: { trips: 11400, congestion: 37 },
    },
  },
  {
    id: "parrys",
    name: "Parrys",
    lat: 13.093,
    lng: 80.289,
    satellites: 8,
    periods: {
      morning: { trips: 26400, congestion: 69 },
      afternoon: { trips: 23100, congestion: 59 },
      evening: { trips: 25700, congestion: 64 },
      night: { trips: 9800, congestion: 33 },
    },
  },
];

/** Chennai metropolitan frame used by the city traffic view. */
export const CHENNAI_BOUNDS: [[number, number], [number, number]] = [
  [12.88, 80.068],
  [13.118, 80.318],
];

export const CHENNAI_CENTRE = { lat: 13.045, lng: 80.235 };
