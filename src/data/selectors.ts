import type { CityDensity, District, RankedArea, TransitSlice, TransitProfileId } from "./types";
import type { PeriodId } from "./periods";

const MODES = ["Bus", "Metro", "Car", "Bike", "Walk"] as const;

/** Mode split of aggregated trips by settlement profile. */
const PROFILES: Record<TransitProfileId, Record<string, number>> = {
  metro: { Bus: 0.46, Metro: 0.24, Car: 0.13, Bike: 0.11, Walk: 0.06 },
  urban: { Bus: 0.55, Metro: 0.06, Car: 0.14, Bike: 0.16, Walk: 0.09 },
  regional: { Bus: 0.62, Metro: 0.01, Car: 0.12, Bike: 0.16, Walk: 0.09 },
};

/** Travel behaviour changes across the day; private cars dominate at night. */
const PERIOD_TILT: Record<PeriodId, Record<string, number>> = {
  morning: { Bus: 1.04, Metro: 1.08, Car: 0.95, Bike: 1.05, Walk: 0.8 },
  afternoon: { Bus: 1, Metro: 0.95, Car: 1, Bike: 1, Walk: 1 },
  evening: { Bus: 1.06, Metro: 1.1, Car: 0.92, Bike: 0.95, Walk: 0.85 },
  night: { Bus: 0.8, Metro: 0.7, Car: 1.55, Bike: 1, Walk: 1.35 },
};

function normalise(raw: Record<string, number>): TransitSlice[] {
  const total = MODES.reduce((sum, mode) => sum + (raw[mode] ?? 0), 0) || 1;
  return MODES.map((mode) => ({ mode, share: (raw[mode] ?? 0) / total }));
}

export function transitSplit(profile: TransitProfileId, period: PeriodId): TransitSlice[] {
  const base = PROFILES[profile];
  const tilt = PERIOD_TILT[period];
  return normalise(Object.fromEntries(MODES.map((mode) => [mode, base[mode] * tilt[mode]])));
}

export function aggregateTransit(districts: District[], period: PeriodId): TransitSlice[] {
  const totals: Record<string, number> = Object.fromEntries(MODES.map((mode) => [mode, 0]));
  for (const district of districts) {
    const weight = district.periods[period].trips;
    for (const slice of transitSplit(district.transitProfile, period)) {
      totals[slice.mode] += slice.share * weight;
    }
  }
  return normalise(totals);
}

export interface ScopeMetrics {
  /** Full-day trips for the scope. */
  tripsToday: number;
  /** Trips inside the selected window. */
  trips: number;
  congestion: number;
  avgSpeed: number;
  transit: TransitSlice[];
  isState: boolean;
}

export function stateMetrics(districts: District[], period: PeriodId): ScopeMetrics {
  const duration = districts.reduce((sum, d) => sum + d.periods[period].trips, 0);
  const day = districts.reduce((sum, d) => sum + d.tripsToday, 0);
  const congestion = districts.reduce(
    (sum, d) => sum + d.periods[period].congestion * d.periods[period].trips,
    0,
  );
  const speed = districts.reduce(
    (sum, d) => sum + d.periods[period].avgSpeed * d.periods[period].trips,
    0,
  );

  return {
    tripsToday: day,
    trips: duration,
    congestion: Math.round(congestion / (duration || 1)),
    avgSpeed: Math.round((speed / (duration || 1)) * 10) / 10,
    transit: aggregateTransit(districts, period),
    isState: true,
  };
}

export function districtMetrics(district: District, period: PeriodId): ScopeMetrics {
  const window = district.periods[period];
  return {
    tripsToday: district.tripsToday,
    trips: window.trips,
    congestion: window.congestion,
    avgSpeed: window.avgSpeed,
    transit: transitSplit(district.transitProfile, period),
    isState: false,
  };
}

/** Top five areas for the analytics panel, by congestion score. */
export function rankedAreas(
  city: CityDensity | null,
  districts: District[],
  period: PeriodId,
): { areas: RankedArea[]; anonymous: boolean } {
  if (!city) {
    return {
      anonymous: false,
      areas: [...districts]
        .sort((a, b) => b.periods[period].congestion - a.periods[period].congestion)
        .slice(0, 5)
        .map((d) => ({
          id: d.id,
          name: d.name,
          trips: d.periods[period].trips,
          congestion: d.periods[period].congestion,
          anonymous: false,
        })),
    };
  }

  const named = city.zones.filter((zone) => zone.name);
  const pool = named.length > 0 ? named : city.zones;
  return {
    anonymous: named.length === 0,
    areas: [...pool]
      .sort((a, b) => b.series[period].congestion - a.series[period].congestion)
      .slice(0, 5)
      .map((zone) => ({
        id: zone.id,
        name: zone.name ?? zone.code,
        trips: zone.series[period].trips,
        congestion: zone.series[period].congestion,
        anonymous: !zone.name,
      })),
  };
}
