import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppLoader } from "@/components/layout/AppLoader";
import { MobilityMap } from "@/components/map/MobilityMap";
import { AnalyticsPanel } from "@/components/panel/AnalyticsPanel";
import {
  GCC_WARD_BOUNDS,
  GCC_WARD_BY_NO,
  GCC_ZONE_BOUNDS,
  GCC_ZONE_BY_ID,
} from "@/data/chennai-gcc";
import { getDistrictById } from "@/data/districts";
import { DEFAULT_REGION, REGIONS, regionName, type RegionId } from "@/data/regions";
import {
  HEAT_WINDOW_BY_ID,
  PERIODS,
  type HeatWindowId,
  type SummaryWindow,
  type TimeWindowDefinition,
} from "@/data/periods";
import { districtMetrics, rankedAreas, stateMetrics, wardMetrics, zoneMetrics } from "@/data/selectors";
import { useCityDensity, useStateOverview } from "@/data/source";
import { useTripSummaries } from "@/data/trips";
import { useTimeline } from "@/hooks/useTimeline";
import { useAuth } from "@/auth/AuthContext";
import { isDistrictLocked, ROLE_LABELS } from "@/auth/roles";

export function DashboardPage() {
  const { logout, user, claims, activeRegion, canSwitchRegion, setActiveRegion } = useAuth();
  // Jurisdiction comes from the Firebase custom claim. Non-super-admin users
  // are locked to that region; only Super Admin can switch (activeRegion).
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
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [wardNo, setWardNo] = useState<number | null>(null);
  const [summaryWindow, setSummaryWindow] = useState<SummaryWindow | null>(null);
  const city = useCityDensity(districtId, region);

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
    setZoneId(null);
    setWardNo(null);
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
  const zone = zoneId ? (GCC_ZONE_BY_ID.get(zoneId) ?? null) : null;
  const wardData = wardNo !== null ? (GCC_WARD_BY_NO.get(wardNo) ?? null) : null;
  const ward = wardData ? wardData.ward : null;

  const metrics = useMemo(() => {
    if (ward !== null) {
      const scoped = wardMetrics(ward, period.id, summaryWindow);
      if (scoped) return scoped;
    }
    if (zoneId) {
      const scoped = zoneMetrics(zoneId, period.id, summaryWindow);
      if (scoped) return scoped;
    }
    return district
      ? districtMetrics(district, period.id, summaryWindow)
      : stateMetrics(overview.districts, period.id, summaryWindow);
  }, [ward, zoneId, district, overview.districts, period.id, summaryWindow]);

  const ranked = useMemo(
    () => rankedAreas(city, overview.districts, period.id, zoneId),
    [city, overview.districts, period.id, zoneId],
  );

  // Frame the selected ward, else the selected zone, else the city/district.
  const focusBounds = useMemo(() => {
    if (ward !== null) return GCC_WARD_BOUNDS.get(ward) ?? null;
    if (zoneId) return GCC_ZONE_BOUNDS.get(zoneId) ?? null;
    return null;
  }, [ward, zoneId]);

  const scopeName = wardData
    ? `Ward ${wardData.ward} · Zone ${wardData.zoneId} ${wardData.zoneName}`
    : zone
      ? `Zone ${zone.zoneId} · ${zone.name}`
      : city?.hasWardData
        ? "Greater Chennai Corporation"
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
      setDistrictId(id);
      setZoneId(null);
      setWardNo(null);
      setSummaryWindow(null);
      seek(0);
    },
    [seek, lockedDistrict],
  );

  const selectZone = useCallback(
    (id: string) => {
      setDistrictId("chennai");
      setZoneId(id);
      setWardNo(null);
      setSummaryWindow(null);
      seek(0);
    },
    [seek],
  );

  const selectWard = useCallback(
    (nextWard: number) => {
      const record = GCC_WARD_BY_NO.get(nextWard);
      if (!record) return;
      setDistrictId("chennai");
      setZoneId(record.zoneId);
      setWardNo(nextWard);
      setSummaryWindow(null);
      seek(0);
    },
    [seek],
  );

  const backToState = useCallback(() => {
    // District officers stay on their assigned district.
    if (!lockedDistrict) setDistrictId(null);
    setZoneId(null);
    setWardNo(null);
    setSummaryWindow(null);
    pause();
    seek(0);
  }, [pause, seek, lockedDistrict]);

  const backToDistrict = useCallback(() => {
    setZoneId(null);
    setWardNo(null);
    setSummaryWindow(null);
    pause();
    seek(0);
  }, [pause, seek]);

  const backToZone = useCallback(() => {
    setWardNo(null);
    setSummaryWindow(null);
    pause();
    seek(0);
  }, [pause, seek]);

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
            zone={zone}
            ward={ward}
            focusBounds={focusBounds}
            districtCount={overview.districts.length}
            stateTrips={stateTrips}
            timeline={value}
            period={period}
            playing={playing}
            trips={tripState.trips}
            heatWindow={heatWindow}
            onSelectDistrict={selectDistrict}
            onSelectZone={selectZone}
            onSelectWard={selectWard}
            onBack={backToState}
            onBackToDistrict={backToDistrict}
            onBackToZone={backToZone}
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
          isCity={Boolean(city?.hasWardData)}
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
