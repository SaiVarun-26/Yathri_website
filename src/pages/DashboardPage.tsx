import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppLoader } from "@/components/layout/AppLoader";
import { MobilityMap } from "@/components/map/MobilityMap";
import { AnalyticsPanel, type PanelScope } from "@/components/panel/AnalyticsPanel";
import { getDistrictById } from "@/data/districts";
import { DEFAULT_REGION, REGIONS, regionName, type RegionId } from "@/data/regions";
import {
  HEAT_WINDOW_BY_ID,
  PERIODS,
  type HeatWindowId,
  type SummaryWindow,
  type TimeWindowDefinition,
} from "@/data/periods";
import {
  districtMetrics,
  localityMetrics,
  rankedAreas,
  stateMetrics,
} from "@/data/selectors";
import { useCityDensity, useStateOverview } from "@/data/source";
import { useTripSummaries } from "@/data/trips";
import { useTimeline } from "@/hooks/useTimeline";
import { useAuth } from "@/auth/AuthContext";
import { isDistrictLocked, ROLE_LABELS } from "@/auth/roles";

const SWITCH_MS = 200;

export function DashboardPage() {
  const { logout, user, claims, activeRegion, canSwitchRegion, setActiveRegion } = useAuth();
  // Jurisdiction comes from the Firebase profile. Non-super-admin users are
  // locked to that region; only Super Admin can switch (activeRegion).
  const region: RegionId = activeRegion ?? DEFAULT_REGION;
  // District officers open directly on their assigned district and cannot
  // leave it from the UI (security rules enforce the same scope).
  const lockedDistrict = useMemo(
    () =>
      isDistrictLocked(claims) && claims.district && getDistrictById(region, claims.district)
        ? claims.district
        : null,
    [claims, region],
  );
  const overview = useStateOverview(region);
  const [districtId, setDistrictId] = useState<string | null>(() => lockedDistrict);
  const [localityId, setLocalityId] = useState<string | null>(null);
  const [summaryWindow, setSummaryWindow] = useState<SummaryWindow | null>(null);
  const city = useCityDensity(districtId, region);

  // Brief cross-fade/skeleton state for scope changes (state <-> district <-> locality).
  const [switching, setSwitching] = useState(false);
  const switchTimer = useRef<number | null>(null);
  const beginSwitch = useCallback(() => {
    setSwitching(true);
    if (switchTimer.current !== null) window.clearTimeout(switchTimer.current);
    switchTimer.current = window.setTimeout(() => {
      switchTimer.current = null;
      setSwitching(false);
    }, SWITCH_MS);
  }, []);
  useEffect(
    () => () => {
      if (switchTimer.current !== null) window.clearTimeout(switchTimer.current);
    },
    [],
  );

  const [preloaded, setPreloaded] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [overlayVisible, setOverlayVisible] = useState(true);
  const readyFired = useRef(false);

  const handleMapReady = useCallback(() => {
    if (readyFired.current) return;
    readyFired.current = true;
    setMapReady(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      import("leaflet"),
      import("@/data/zones"),
      import("@/data/selectors"),
      import("@/data/trips"),
      import("@/data/geography").then((mod) => mod.loadDistrictGeometry(region)),
    ])
      .then(() => {
        if (!cancelled) setPreloaded(true);
      })
      .catch(() => {
        if (!cancelled) setPreloaded(true);
      });
    const fallback = window.setTimeout(() => {
      if (!cancelled) setPreloaded(true);
    }, 6000);
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
    };
  }, [region]);

  useEffect(() => {
    const fallback = window.setTimeout(() => {
      setMapReady(true);
    }, 5000);
    return () => window.clearTimeout(fallback);
  }, []);

  useEffect(() => {
    if (preloaded && mapReady) {
      const t = window.setTimeout(() => setOverlayVisible(false), 220);
      return () => window.clearTimeout(t);
    }
  }, [preloaded, mapReady]);
  const { value, playing, period, seek, toggle, pause, scrub } = useTimeline();
  const tripState = useTripSummaries(Boolean(user), region);

  useEffect(() => {
    if (lockedDistrict) setDistrictId(lockedDistrict);
  }, [lockedDistrict]);

  // Switching jurisdiction (Super Admin only) clears all previous-region state.
  const previousRegion = useRef(region);
  useEffect(() => {
    if (previousRegion.current === region) return;
    previousRegion.current = region;
    setDistrictId(lockedDistrict);
    setLocalityId(null);
    setSummaryWindow(null);
    pause();
    seek(0);
  }, [region, lockedDistrict, pause, seek]);

  const heatWindow: HeatWindowId = summaryWindow ?? period.id;
  const analyticsWindow: TimeWindowDefinition = summaryWindow
    ? HEAT_WINDOW_BY_ID[summaryWindow]
    : period;

  // Only districts of the active region can resolve.
  const district = districtId ? getDistrictById(region, districtId) : null;
  const locality =
    localityId && city?.hasLocalityData
      ? (city.localities.find((item) => item.id === localityId) ?? null)
      : null;

  const metrics = useMemo(() => {
    if (locality) {
      const scoped = localityMetrics(locality.id, period.id, summaryWindow);
      if (scoped) return scoped;
    }
    return district
      ? districtMetrics(district, period.id, summaryWindow)
      : stateMetrics(overview.districts, period.id, summaryWindow);
  }, [locality, district, overview.districts, period.id, summaryWindow]);

  // Analytics scope always mirrors what the map shows.
  const scope: PanelScope = locality
    ? "locality"
    : district
      ? city?.hasLocalityData
        ? "city"
        : "district"
      : "state";

  const ranked = useMemo(() => {
    if (scope === "state") {
      return rankedAreas(null, overview.districts, period.id);
    }
    if (scope === "city" || scope === "locality") {
      return rankedAreas(city, overview.districts, period.id);
    }
    // District without a locality dataset: never show the whole state's list.
    return { areas: [], anonymous: false };
  }, [scope, city, overview.districts, period.id]);

  const scopeName = locality
    ? locality.name
    : city?.hasLocalityData
      ? "Chennai"
      : district
        ? `${district.name} district`
        : regionName(region);

  useEffect(() => {
    console.info(`✓ Analytics updated: ${scopeName} · ${analyticsWindow.label}`);
  }, [scopeName, analyticsWindow, metrics, ranked]);

  const stateTrips = useMemo(
    () => overview.districts.reduce((sum, item) => sum + item.tripsToday, 0),
    [overview.districts],
  );

  const selectDistrict = useCallback(
    (id: string) => {
      if (lockedDistrict && id !== lockedDistrict) return;
      beginSwitch();
      setDistrictId(id);
      setLocalityId(null);
      setSummaryWindow(null);
      seek(0);
    },
    [seek, lockedDistrict, beginSwitch],
  );

  const selectLocality = useCallback(
    (id: string | null) => {
      beginSwitch();
      setLocalityId(id);
    },
    [beginSwitch],
  );

  const backToState = useCallback(() => {
    // District officers stay on their assigned district.
    if (!lockedDistrict) setDistrictId(null);
    beginSwitch();
    setLocalityId(null);
    setSummaryWindow(null);
    pause();
    seek(0);
  }, [pause, seek, lockedDistrict, beginSwitch]);

  const backToDistrict = useCallback(() => {
    beginSwitch();
    setLocalityId(null);
    setSummaryWindow(null);
    pause();
    seek(0);
  }, [pause, seek, beginSwitch]);

  /** Time filter: period windows drive the timeline; 24 h / 7 d are summary windows. */
  const selectWindow = useCallback(
    (next: HeatWindowId) => {
      if (next === "last24h" || next === "last7d") {
        pause();
        setSummaryWindow(next);
        return;
      }
      setSummaryWindow(null);
      const index = PERIODS.findIndex((item) => item.id === next);
      if (index >= 0) seek(index);
    },
    [pause, seek],
  );

  const togglePlayback = useCallback(() => {
    if (summaryWindow) {
      setSummaryWindow(null);
      const index = PERIODS.findIndex((item) => item.id === period.id);
      if (index >= 0) seek(index);
    }
    toggle();
  }, [summaryWindow, period.id, seek, toggle]);

  const handleScrub = useCallback(
    (next: number) => {
      setSummaryWindow(null);
      scrub(next);
    },
    [scrub],
  );

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-background">
      <AppHeader updatedAt={overview.updatedAt} regionName={regionName(region)} />

      <div className="flex shrink-0 items-center justify-end gap-3 border-b border-border bg-white px-5 py-1.5 text-[11px] text-muted-foreground">
        <span>
          Logged in as <span className="font-medium text-foreground">{user?.email ?? "—"}</span>
        </span>
        <span className="rounded-[2px] border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]">
          {claims.role ? ROLE_LABELS[claims.role] : "Viewer"}
        </span>
        <span className="rounded-[2px] border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]">
          {regionName(region)}
        </span>
        {canSwitchRegion ? (
          <label className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.08em]">Region</span>
            <select
              aria-label="Switch region"
              value={region}
              onChange={(event) => setActiveRegion(event.target.value as RegionId)}
              className="h-6 rounded-[4px] border border-border bg-white px-1.5 text-[11px] text-foreground"
            >
              {REGIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button
          type="button"
          onClick={() => logout()}
          className="rounded-[4px] border border-border px-2 py-0.5 text-[11px] hover:bg-secondary"
        >
          Logout
        </button>
      </div>

      <main className="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5 lg:flex-row lg:overflow-hidden">
        <section
          aria-label="Traffic density map"
          className="relative h-[58vh] min-h-[420px] shrink-0 overflow-hidden rounded-lg border border-border bg-white shadow-card lg:h-auto lg:min-h-0 lg:flex-1"
        >
          <MobilityMap
            region={region}
            city={city}
            district={district}
            districts={overview.districts}
            localityId={locality?.id ?? null}
            districtCount={overview.districts.length}
            stateTrips={stateTrips}
            timeline={value}
            playing={playing}
            trips={tripState.trips}
            heatWindow={heatWindow}
            switching={switching}
            onSelectDistrict={selectDistrict}
            onSelectLocality={selectLocality}
            onBack={backToState}
            onBackToDistrict={backToDistrict}
            onSelectWindow={selectWindow}
            onTogglePlay={togglePlayback}
            onScrub={handleScrub}
            onReady={handleMapReady}
          />
        </section>

        <AnalyticsPanel
          metrics={metrics}
          ranked={ranked.areas}
          anonymousAreas={ranked.anonymous}
          scopeName={scopeName}
          period={analyticsWindow}
          scope={scope}
          switching={switching}
        />
      </main>

      {overlayVisible && (
        <div
          className={`fixed inset-0 z-[1000] flex items-center justify-center bg-white transition-opacity duration-200 ${
            preloaded && mapReady ? "opacity-0" : "opacity-100"
          }`}
        >
          <AppLoader />
        </div>
      )}
    </div>
  );
}
