import { useEffect, useState } from "react";
import { DISTRICT_BY_ID, DISTRICTS } from "./districts";
import type { CityDensity, StateOverview } from "./types";
import { buildCityDensity } from "./zones";

/**
 * Read access to the mobility aggregates.
 *
 * The mock source below is the only implementation today. A Firebase Realtime
 * Database source can replace it without touching the UI: point `subscribeState`
 * at `onValue(ref(db, "/state"))` and `subscribeCity` at
 * `onValue(ref(db, `/cities/${id}/zones`))`, keeping the same shapes.
 */
export interface MobilitySource {
  readState(): StateOverview;
  readCity(districtId: string): CityDensity | null;
  subscribeState(listener: (state: StateOverview) => void): () => void;
  subscribeCity(districtId: string, listener: (city: CityDensity) => void): () => void;
}

const state: StateOverview = {
  districts: DISTRICTS,
  // The aggregation job last completed two minutes before the session opened.
  updatedAt: Date.now() - 2 * 60 * 1000,
};

export const mobilitySource: MobilitySource = {
  readState: () => state,
  readCity: (districtId) => {
    const district = DISTRICT_BY_ID.get(districtId);
    return district ? buildCityDensity(district) : null;
  },
  subscribeState: (listener) => {
    listener(state);
    return () => undefined;
  },
  subscribeCity: (districtId, listener) => {
    const district = DISTRICT_BY_ID.get(districtId);
    if (district) listener(buildCityDensity(district));
    return () => undefined;
  },
};

export function useStateOverview(): StateOverview {
  const [overview, setOverview] = useState<StateOverview>(() => mobilitySource.readState());
  useEffect(() => mobilitySource.subscribeState(setOverview), []);
  return overview;
}

export function useCityDensity(districtId: string | null): CityDensity | null {
  const [city, setCity] = useState<CityDensity | null>(() =>
    districtId ? mobilitySource.readCity(districtId) : null,
  );

  useEffect(() => {
    if (!districtId) {
      setCity(null);
      return;
    }
    setCity(mobilitySource.readCity(districtId));
    return mobilitySource.subscribeCity(districtId, setCity);
  }, [districtId]);

  return city;
}
