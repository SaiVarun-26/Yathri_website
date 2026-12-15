import { useCallback, useEffect, useRef } from "react";
import {
  MapContainer,
  ScaleControl,
  TileLayer,
  ZoomControl,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import { boundsToLatLng, DISTRICT_FEATURES, TN_BOUNDS } from "@/data/geography";
import type { PeriodDefinition, PeriodId } from "@/data/periods";
import type { CityDensity, District } from "@/data/types";
import { DistrictLayer } from "./DistrictLayer";
import { HeatmapLayer } from "./HeatmapLayer";
import { HeatLegend, StateSummary } from "./MapLegend";
import { MapBreadcrumb } from "./MapBreadcrumb";
import { PrivacyStrip } from "./PrivacyStrip";
import { TimeFilter } from "./TimeFilter";

const TAMIL_NADU_BOUNDS = boundsToLatLng(TN_BOUNDS);

const MAX_BOUNDS: [[number, number], [number, number]] = [
  [6.6, 75.2],
  [15.2, 82.8],
];

interface MapControllerProps {
  bounds: [[number, number], [number, number]] | null;
}

/** Frames the state initially, then animates between state and city views. */
function MapController({ bounds }: MapControllerProps) {
  const map = useMap();
  const firstRun = useRef(true);
  const boundsRef = useRef(bounds);
  const userMoved = useRef(false);
  const programmaticFrame = useRef(0);

  boundsRef.current = bounds;

  const frame = useCallback(
    (animate: boolean) => {
      const target = L.latLngBounds(boundsRef.current ?? TAMIL_NADU_BOUNDS);
      programmaticFrame.current = Date.now();

      const reduceMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (animate && !reduceMotion) {
        map.flyToBounds(target, {
          padding: [20, 20],
          duration: 1.5,
          easeLinearity: 0.26,
        });

        // Frames can be throttled (background tab, reduced motion). Land on the
        // target view even if the fly animation never receives a frame.
        window.setTimeout(() => {
          if (!map.getContainer().isConnected) return;
          const targetZoom = map.getBoundsZoom(target, false, L.point(20, 20));
          const targetCenter = target.getCenter();
          const remaining = map
            .project(targetCenter, targetZoom)
            .distanceTo(map.project(map.getCenter(), map.getZoom()));
          if (remaining > 4 || Math.abs(map.getZoom() - targetZoom) > 0.01) {
            map.fitBounds(target, { padding: [20, 20], animate: false });
          }
        }, 1700);
      } else {
        map.invalidateSize({ animate: false });
        map.fitBounds(target, { padding: [20, 20], animate: false });
      }
    },
    [map],
  );

  useEffect(() => {
    console.info("✓ Map created");
    map.invalidateSize({ animate: false });
    if (firstRun.current) {
      firstRun.current = false;
      frame(false);
      return;
    }
    userMoved.current = false;
    frame(true);
  }, [bounds, frame, map]);

  // The map is laid out by flexbox, so reframe once the real size is known
  // (and after window or panel resizes) unless the planner has panned already.
  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      if (!userMoved.current) frame(false);
    });
    observer.observe(container);

    const markMoved = () => {
      if (Date.now() - programmaticFrame.current > 80) userMoved.current = true;
    };
    map.on("dragstart", markMoved);
    map.on("zoomstart", markMoved);

    return () => {
      observer.disconnect();
      map.off("dragstart", markMoved);
      map.off("zoomstart", markMoved);
    };
  }, [map, frame]);

  return null;
}

interface MobilityMapProps {
  city: CityDensity | null;
  district: District | null;
  districtCount: number;
  stateTrips: number;
  timeline: number;
  period: PeriodDefinition;
  playing: boolean;
  onSelectDistrict: (districtId: string) => void;
  onBack: () => void;
  onTogglePlay: () => void;
  onScrub: (value: number) => void;
  onSelectPeriod: (period: PeriodId) => void;
  onReady?: () => void;
}

export function MobilityMap({
  city,
  district,
  districtCount,
  stateTrips,
  timeline,
  period,
  playing,
  onSelectDistrict,
  onBack,
  onTogglePlay,
  onScrub,
  onSelectPeriod,
  onReady,
}: MobilityMapProps) {
  const readyFired = useRef(false);
  const geoReady = Array.isArray(DISTRICT_FEATURES) && DISTRICT_FEATURES.length > 0;

  useEffect(() => {
    if (!geoReady) console.error("GeoJSON load failed: no district features found");
  }, [geoReady]);

  useEffect(() => {
    const fallback = window.setTimeout(() => {
      if (readyFired.current) return;
      readyFired.current = true;
      onReady?.();
    }, 2500);
    return () => window.clearTimeout(fallback);
  }, [onReady]);
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#eef1f5]">
      <MapContainer
        center={[10.8, 78.7]}
        zoom={7}
        minZoom={6}
        maxZoom={15}
        zoomSnap={0.25}
        zoomControl={false}
        attributionControl={false}
        maxBounds={MAX_BOUNDS}
        maxBoundsViscosity={0.7}
        className="h-full w-full"
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          subdomains={["a", "b", "c"]}
          maxZoom={19}
          eventHandlers={{
            load: () => {
              console.info("✓ Tile layer loaded");
              if (readyFired.current) return;
              readyFired.current = true;
              onReady?.();
            },
            tileerror: () => console.warn("Tile failed to load"),
          }}
        />

        <MapController bounds={city?.bounds ?? null} />

        {city ? (
          <HeatmapLayer key={city.districtId} city={city} timeline={timeline} period={period.id} />
        ) : geoReady ? (
          <DistrictLayer onSelect={onSelectDistrict} />
        ) : null}

        <ZoomControl position="bottomright" />
        <ScaleControl position="bottomright" imperial={false} maxWidth={90} />
      </MapContainer>

      <div className="pointer-events-none absolute inset-0 z-[500] flex flex-col p-3 pb-10">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col items-start gap-2">
            <MapBreadcrumb district={district} onBack={onBack} />
            <div className="pointer-events-auto">
              {city ? (
                <TimeFilter
                  period={period}
                  value={timeline}
                  playing={playing}
                  onSelectPeriod={onSelectPeriod}
                  onToggle={onTogglePlay}
                  onScrub={onScrub}
                />
              ) : (
                <StateSummary districtCount={districtCount} totalTrips={stateTrips} />
              )}
            </div>
          </div>
        </div>

        <div className="mt-auto">
          {city ? (
            <div className="pointer-events-auto w-fit">
              <HeatLegend />
            </div>
          ) : null}
        </div>
      </div>

      {!geoReady ? (
        <div className="absolute inset-0 z-[600] flex items-center justify-center bg-white/90 p-4">
          <p className="rounded-md border border-destructive/30 bg-white px-4 py-3 text-sm font-medium text-destructive shadow-card">
            District boundaries could not be loaded. Reload the page or contact the administrator.
          </p>
        </div>
      ) : null}

      <PrivacyStrip />
    </div>
  );
}
