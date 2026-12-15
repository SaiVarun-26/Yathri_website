import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppLoader } from "@/components/layout/AppLoader";
import { MobilityMap } from "@/components/map/MobilityMap";
import { AnalyticsPanel } from "@/components/panel/AnalyticsPanel";
import { DISTRICT_BY_ID } from "@/data/districts";
import { PERIODS, type PeriodId } from "@/data/periods";
import { districtMetrics, rankedAreas, stateMetrics } from "@/data/selectors";
import { useCityDensity, useStateOverview } from "@/data/source";
import { useTimeline } from "@/hooks/useTimeline";
import { useAuth } from "@/auth/AuthContext";

export function DashboardPage() {
  const overview = useStateOverview();
  const [districtId, setDistrictId] = useState<string | null>(null);
  const city = useCityDensity(districtId);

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
      import("@/data/districts"),
      import("@/data/geography"),
      import("@/data/chennai"),
      import("@/data/zones"),
      import("@/data/selectors"),
    ])
      .then(() => {
        if (!cancelled) setPreloaded(true);
      })
      .catch(() => {
        if (!cancelled) setPreloaded(true);
      });
    const fallback = window.setTimeout(() => {
      if (!cancelled) setPreloaded(true);
    }, 4000);
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
    };
  }, []);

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
  const { logout, user, claims } = useAuth();

  const district = districtId ? (DISTRICT_BY_ID.get(districtId) ?? null) : null;

  const metrics = useMemo(
    () =>
      district ? districtMetrics(district, period.id) : stateMetrics(overview.districts, period.id),
    [district, overview.districts, period.id],
  );

  const ranked = useMemo(
    () => rankedAreas(city, overview.districts, period.id),
    [city, overview.districts, period.id],
  );

  useEffect(() => {
    console.info(
      `✓ Analytics updated: ${district ? district.name : "Statewide"} · ${period.label}`,
    );
  }, [district, period, metrics, ranked]);

  const stateTrips = useMemo(
    () => overview.districts.reduce((sum, item) => sum + item.tripsToday, 0),
    [overview.districts],
  );

  const selectDistrict = useCallback(
    (id: string) => {
      setDistrictId(id);
      seek(0);
    },
    [seek],
  );

  const backToState = useCallback(() => {
    setDistrictId(null);
    pause();
    seek(0);
  }, [pause, seek]);

  const selectPeriod = useCallback(
    (id: PeriodId) => {
      const index = PERIODS.findIndex((item) => item.id === id);
      if (index >= 0) seek(index);
    },
    [seek],
  );

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-background">
      <AppHeader updatedAt={overview.updatedAt} />

      <div className="flex shrink-0 items-center justify-end gap-3 border-b border-border bg-white px-5 py-1.5 text-[11px] text-muted-foreground">
        <span>
          Logged in as <span className="font-medium text-foreground">{user?.email ?? "—"}</span>
        </span>
        <span className="rounded-[2px] border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]">
          {claims.role ?? "VIEWER"}
        </span>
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
            city={city}
            district={district}
            districtCount={overview.districts.length}
            stateTrips={stateTrips}
            timeline={value}
            period={period}
            playing={playing}
            onSelectDistrict={selectDistrict}
            onBack={backToState}
            onTogglePlay={toggle}
            onScrub={scrub}
            onSelectPeriod={selectPeriod}
            onReady={handleMapReady}
          />
        </section>

        <AnalyticsPanel
          metrics={metrics}
          ranked={ranked.areas}
          anonymousAreas={ranked.anonymous}
          scopeName={district ? `${district.name} district` : "Statewide"}
          period={period}
          isCity={Boolean(city)}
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