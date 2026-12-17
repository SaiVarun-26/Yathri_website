import { useEffect, useState } from "react";
import { get, onValue, ref, type Unsubscribe } from "firebase/database";
import { database } from "@/lib/firebase";
import { loadDistrictGeometry } from "./geography";
import { reverseGeocode } from "./geoLookup";
import type { HeatWindowId } from "./periods";
import { trafficDataPath, type RegionId } from "./regions";
import { loadDemoTrips } from "./tripDemo";
import type { TripSummary } from "./types";

/**
 * Trip summary source for the GIS heatmap of the ACTIVE REGION.
 *
 * Reads anonymised trip summaries from Firebase Realtime Database at
 *   traffic-data/{region}/heatmaps
 * Each record carries latitude, longitude, timestamp and mode. The Firebase
 * schema is read only and never changed. Security rules only allow a user to
 * read their own region's node.
 *
 * When the database has no readable trip summaries for the region, a
 * deterministic demo set sampled inside that region's real polygons is used.
 *
 * Accepted shapes inside `heatmaps`: a keyed object, an array, `{ trips: [...] }`
 * or any nested group of objects that carry latitude/longitude/timestamp/mode.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface TripSummaryState {
  trips: TripSummary[];
  source: "firebase" | "demo" | "none";
  loading: boolean;
  region: RegionId;
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return Number.NaN;
}

function toTimestampMs(value: unknown): number {
  if (typeof value === "number") {
    // Seconds since epoch or milliseconds since epoch.
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric < 1e12 ? numeric * 1000 : numeric;
  }
  return 0;
}

function isTripLike(record: Record<string, unknown>): boolean {
  const hasLat = "latitude" in record || "lat" in record;
  const hasLng = "longitude" in record || "lng" in record || "lon" in record;
  return hasLat && hasLng;
}

function collectTripRecords(value: unknown, depth: number, out: Record<string, unknown>[]) {
  if (!value || typeof value !== "object" || depth > 4 || out.length >= 250000) return;
  if (Array.isArray(value)) {
    for (const item of value) collectTripRecords(item, depth + 1, out);
    return;
  }
  const record = value as Record<string, unknown>;
  if (isTripLike(record)) {
    out.push(record);
    return;
  }
  for (const child of Object.values(record)) collectTripRecords(child, depth + 1, out);
}

/** Normalises a Realtime Database heatmap node into trip summary records. */
export function normalizeTripSummaries(value: unknown): TripSummary[] {
  if (!value || typeof value !== "object") return [];
  const records: Record<string, unknown>[] = [];
  collectTripRecords(value, 0, records);

  const trips: TripSummary[] = [];
  for (const item of records) {
    const latitude = toNumber(item.latitude ?? item.lat);
    const longitude = toNumber(item.longitude ?? item.lng ?? item.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue;
    trips.push({
      latitude,
      longitude,
      timestamp: toTimestampMs(item.timestamp ?? item.ts ?? item.time),
      mode: typeof item.mode === "string" ? item.mode : "unknown",
    });
  }
  return trips;
}

export function istHour(timestamp: number): number {
  return new Date(timestamp + IST_OFFSET_MS).getUTCHours();
}

/** True when a trip timestamp falls inside the selected heat time window. */
export function matchesHeatWindow(trip: TripSummary, windowId: HeatWindowId, now: number): boolean {
  const timestamp = trip.timestamp;
  if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
  if (windowId === "last24h") return timestamp >= now - DAY_MS && timestamp <= now + 60_000;
  if (windowId === "last7d") return timestamp >= now - 7 * DAY_MS && timestamp <= now + 60_000;
  const hour = istHour(timestamp);
  if (windowId === "morning") return hour >= 6 && hour < 10;
  if (windowId === "afternoon") return hour >= 10 && hour < 16;
  if (windowId === "evening") return hour >= 16 && hour < 20;
  return hour >= 20 || hour < 6;
}

/**
 * Resolves district, zone and ward for each trip point from the active
 * region's polygon datasets (reverse geocoding). Points outside the region
 * are dropped: a trip without a district in this region is never guessed.
 */
function enrichTrips(trips: TripSummary[], region: RegionId): TripSummary[] {
  const cache = new Map<string, ReturnType<typeof reverseGeocode>>();
  const result: TripSummary[] = [];
  for (const trip of trips) {
    if (trip.districtId !== undefined) {
      // Already geocoded (demo trips sampled inside the region's own polygons).
      result.push(trip);
      continue;
    }
    const key = `${trip.latitude.toFixed(5)},${trip.longitude.toFixed(5)}`;
    let location = cache.get(key);
    if (!location) {
      location = reverseGeocode(region, trip.latitude, trip.longitude);
      cache.set(key, location);
    }
    if (!location.districtId) continue; // not inside the active region
    result.push({
      ...trip,
      districtId: location.districtId,
      districtName: location.districtName,
      corporation: location.corporation,
      zoneId: location.zoneId,
      ward: location.ward,
    });
  }
  return result;
}

/**
 * Loads trip summaries for the active region from Firebase Realtime Database
 * (`traffic-data/{region}/heatmaps`), with a region-only demo fallback.
 */
export function useTripSummaries(enabled: boolean, region: RegionId): TripSummaryState {
  const [state, setState] = useState<TripSummaryState>({
    trips: [],
    source: "none",
    loading: true,
    region,
  });

  useEffect(() => {
    if (!enabled) {
      setState({ trips: [], source: "none", loading: false, region });
      return;
    }
    let cancelled = false;
    let unsubscribe: Unsubscribe | null = null;

    // Never keep another region's points in memory while the new region loads.
    setState({ trips: [], source: "none", loading: true, region });

    const useDemo = async () => {
      try {
        const trips = await loadDemoTrips(region);
        if (!cancelled) setState({ trips, source: "demo", loading: false, region });
      } catch {
        if (!cancelled) setState({ trips: [], source: "none", loading: false, region });
      }
    };

    const start = async () => {
      try {
        await loadDistrictGeometry(region);
      } catch {
        // Reverse geocoding returns no district; no points are guessed.
      }
      if (cancelled) return;

      if (!database) {
        await useDemo();
        return;
      }

      const path = trafficDataPath(region, "heatmaps");
      try {
        const snapshot = await get(ref(database, path));
        if (cancelled) return;
        const trips = enrichTrips(normalizeTripSummaries(snapshot.exists() ? snapshot.val() : null), region);
        if (trips.length > 0) {
          setState({ trips, source: "firebase", loading: false, region });
          // Keep the heat layer live when the backend publishes new summaries.
          unsubscribe = onValue(ref(database, path), (next) => {
            if (cancelled) return;
            const fresh = enrichTrips(normalizeTripSummaries(next.val()), region);
            if (fresh.length > 0) {
              setState({ trips: fresh, source: "firebase", loading: false, region });
            }
          });
          return;
        }
      } catch {
        // Permission or connection problem. Only the region's demo data may be used.
      }
      await useDemo();
    };

    void start();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [enabled, region]);

  return state;
}

/** Per-trip intensity so every window keeps a readable density range. */
export function heatIntensityFor(windowId: HeatWindowId): number {
  if (windowId === "last7d") return 0.35;
  if (windowId === "last24h") return 2.1;
  return 1;
}

/**
 * Selects trips for a district and time window, and returns heat points.
 * Only trips whose district was resolved by the polygon dataset are used.
 */
export function buildHeatPoints(
  trips: TripSummary[],
  windowId: HeatWindowId,
  districtId: string | null,
  now = Date.now(),
): [number, number, number][] {
  if (!districtId) return [];
  const intensity = heatIntensityFor(windowId);
  const points: [number, number, number][] = [];
  for (const trip of trips) {
    if (trip.districtId !== districtId) continue;
    if (districtId === "chennai" && trip.ward == null) continue;
    if (!matchesHeatWindow(trip, windowId, now)) continue;
    points.push([trip.latitude, trip.longitude, intensity]);
  }
  return points;
}
