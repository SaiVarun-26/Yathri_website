import { useEffect, useState } from "react";
import { onValue, ref as dbRef } from "firebase/database";
import { database } from "@/lib/firebase";
import { districtsForRegion, getDistrictById } from "./districts";
import { PERIODS, type PeriodId } from "./periods";
import { trafficDataPath, type RegionId } from "./regions";
import type { CityDensity, District, PeriodMetrics, StateOverview, TransitProfileId } from "./types";
import { buildCityDensity } from "./zones";

/**
 * Region-scoped read access to the mobility aggregates.
 *
 * Data is loaded ONLY for the active region. Realtime Database nodes are
 * `traffic-data/{region}/districts` and `traffic-data/{region}/cities`, and the
 * Firebase rules allow a user to read only their own region.
 *
 * When the database has no readable aggregates for the region, the bundled
 * dataset for THAT region only is used (no other region is loaded).
 */

function bundledOverview(region: RegionId): StateOverview {
  return {
    districts: districtsForRegion(region),
    // The aggregation job last completed two minutes before the session opened.
    updatedAt: Date.now() - 2 * 60 * 1000,
  };
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function mergeDistrict(base: District, raw: Record<string, unknown>): District {
  const tripsToday = num(raw.tripsToday ?? raw.trips) ?? base.tripsToday;
  const congestion =
    num(raw.congestion) !== null ? clampNumber(num(raw.congestion)!, 0, 100) : base.congestion;
  const avgSpeed = num(raw.avgSpeed ?? raw.speed) ?? base.avgSpeed;
  const profile = raw.transitProfile;
  const transitProfile: TransitProfileId =
    profile === "metro" || profile === "urban" || profile === "regional"
      ? profile
      : base.transitProfile;

  const rawPeriods =
    raw.periods && typeof raw.periods === "object"
      ? (raw.periods as Record<string, unknown>)
      : null;

  const periods = { ...base.periods };
  for (const period of PERIODS) {
    const rawPeriod = rawPeriods?.[period.id];
    if (rawPeriod && typeof rawPeriod === "object") {
      const p = rawPeriod as Record<string, unknown>;
      const fallback = base.periods[period.id as PeriodId];
      periods[period.id] = {
        trips: num(p.trips) ?? fallback.trips,
        congestion:
          num(p.congestion) !== null
            ? clampNumber(num(p.congestion)!, 0, 100)
            : fallback.congestion,
        avgSpeed: num(p.avgSpeed ?? p.speed) ?? fallback.avgSpeed,
      };
    }
  }

  const metrics: PeriodMetrics[] = PERIODS.map((period) => base.periods[period.id]);
  const totalWindow = metrics.reduce((sum, item) => sum + item.trips, 0);
  // Keep period trips consistent with the day total if the backend only sends day data.
  if (!rawPeriods && num(raw.tripsToday ?? raw.trips) !== null) {
    const scale = tripsToday / (totalWindow || 1);
    for (const period of PERIODS) {
      const current = periods[period.id];
      periods[period.id] = { ...current, trips: Math.round(current.trips * scale) };
    }
  }

  return {
    ...base,
    tripsToday,
    congestion,
    avgSpeed,
    transitProfile,
    periods,
  };
}

/**
 * Applies remote district aggregates that belong to this region's district list.
 * Unknown districts (for example another region's districts) are ignored.
 */
function mergeRemoteDistricts(base: StateOverview, value: unknown): StateOverview | null {
  if (!value || typeof value !== "object") return null;
  const root = value as Record<string, unknown>;
  const records =
    root.districts && typeof root.districts === "object"
      ? (root.districts as Record<string, unknown>)
      : root;

  const byId = new Map(base.districts.map((district) => [district.id, district]));
  const merged = new Map<string, District>();
  for (const [id, raw] of Object.entries(records)) {
    if (!raw || typeof raw !== "object") continue;
    const baseDistrict = byId.get(id);
    if (!baseDistrict) continue; // outside the active region: never loaded
    merged.set(id, mergeDistrict(baseDistrict, raw as Record<string, unknown>));
  }
  if (merged.size === 0) return null;

  const districts = base.districts
    .map((district) => merged.get(district.id) ?? district)
    .sort((a, b) => b.tripsToday - a.tripsToday);
  const updatedAt = num(root.updatedAt) ?? base.updatedAt;
  return { districts, updatedAt };
}

export function useStateOverview(region: RegionId): StateOverview {
  const [overview, setOverview] = useState<StateOverview>(() => bundledOverview(region));

  useEffect(() => {
    // Reset to this region's own dataset before any remote read completes.
    const base = bundledOverview(region);
    setOverview(base);
    if (!database) return;

    const path = trafficDataPath(region, "districts");
    const unsubscribe = onValue(
      dbRef(database, path),
      (snap) => {
        const merged = mergeRemoteDistricts(base, snap.exists() ? snap.val() : null);
        setOverview(merged ?? base);
      },
      () => setOverview(base),
    );
    return () => unsubscribe();
  }, [region]);

  return overview;
}

export function useCityDensity(districtId: string | null, region: RegionId): CityDensity | null {
  const [city, setCity] = useState<CityDensity | null>(() =>
    districtId ? buildCityDensityForRegion(districtId, region) : null,
  );

  useEffect(() => {
    if (!districtId) {
      setCity(null);
      return;
    }
    setCity(buildCityDensityForRegion(districtId, region));
  }, [districtId, region]);

  return city;
}

/** Resolves a district only when it belongs to the active region. */
function buildCityDensityForRegion(districtId: string, region: RegionId): CityDensity | null {
  const district = getDistrictById(region, districtId);
  return district ? buildCityDensity(district, region) : null;
}
