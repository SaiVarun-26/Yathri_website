import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GeoJSON,
  MapContainer,
  ScaleControl,
  TileLayer,
  ZoomControl,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import type { FeatureCollection } from "geojson";
import {
  boundsToLatLng,
  getDistrictFeature,
  getDistrictFeatures,
  loadDistrictGeometry,
  polygonsOf,
  regionBounds,
  type DistrictFeature,
} from "@/data/geography";
import type { RegionId } from "@/data/regions";
import { HEAT_WINDOW_BY_ID, type HeatWindowId } from "@/data/periods";
import type { CityDensity, District, TripSummary } from "@/data/types";
import { buildHeatPoints } from "@/data/trips";
import {
  localityDayStats,
  localityFeature,
  type LocalityDayStats,
  type LocalityFeature,
} from "@/data/chennai-localities";
import { getDistrictById } from "@/data/districts";
import { HEAT_GRADIENT } from "@/lib/heat";
import { heatLayer, type HeatLayer } from "@/lib/heatLayer";
import { DistrictLayer } from "./DistrictLayer";
import { DistrictPopup } from "./DistrictPopup";
import { LocalityLayer } from "./LocalityLayer";
import { LocalityPopup } from "./LocalityPopup";
import { LocalitySearch } from "./LocalitySearch";
import { HeatLegend, StateSummary } from "./MapLegend";
import { MapBreadcrumb } from "./MapBreadcrumb";
import { PrivacyStrip } from "./PrivacyStrip";
import { TimeFilter } from "./TimeFilter";

// Safety fallback only; the active region bounds are always passed in.
const FALLBACK_BOUNDS: [[number, number], [number, number]] = [
  [6.6, 75.2],
  [15.2, 82.8],
];

interface MapControllerProps {
  bounds: [[number, number], [number, number]] | null;
}

/** Frames the state initially, then animates between state and district views. */
function MapController({ bounds }: MapControllerProps) {
  const map = useMap();
  const firstRun = useRef(true);
  const boundsRef = useRef(bounds);
  const userMoved = useRef(false);
  const programmaticFrame = useRef(0);

  boundsRef.current = bounds;

  const frame = useCallback(
    (animate: boolean) => {
      const target = L.latLngBounds(boundsRef.current ?? FALLBACK_BOUNDS);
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

/** Real district boundary shown when no locality dataset is published for a district. */
function DistrictOutline({ feature }: { feature: DistrictFeature | null }) {
  const data = useMemo<FeatureCollection | null>(
    () => (feature ? { type: "FeatureCollection", features: [feature] } : null),
    [feature],
  );
  if (!data) return null;
  return (
    <GeoJSON
      key={feature?.properties.id}
      data={data}
      interactive={false}
      style={{
        color: "#1D4ED8",
        weight: 2,
        fillColor: "#DBEAFE",
        fillOpacity: 0.35,
      }}
    />
  );
}

/** Single canvas heat layer for a non-Chennai district, clipped to its boundary. */
function DistrictHeat({
  feature,
  districtId,
  trips,
  heatWindow,
}: {
  feature: DistrictFeature;
  districtId: string;
  trips: TripSummary[];
  heatWindow: HeatWindowId;
}) {
  const map = useMap();
  const layerRef = useRef<HeatLayer | null>(null);

  const clip = useMemo<number[][][][]>(
    () =>
      polygonsOf(feature.geometry).map((polygon) =>
        polygon.map((ring) =>
          (ring as number[][]).map(([lng, lat]) => [lat, lng] as [number, number]),
        ),
      ),
    [feature],
  );

  const points = useMemo(
    () => buildHeatPoints(trips, heatWindow, districtId),
    [trips, heatWindow, districtId],
  );

  useEffect(() => {
    const heat = heatLayer(points, {
      radius: 14,
      blur: 12,
      max: 24,
      maxZoom: 11,
      minOpacity: 0.02,
      gradient: HEAT_GRADIENT,
      clip,
      pane: "overlayPane",
    }).addTo(map);
    layerRef.current = heat;
    return () => {
      map.removeLayer(heat);
      layerRef.current = null;
    };
    // Points are applied by the update effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, clip]);

  useEffect(() => {
    layerRef.current?.setLatLngs(points);
    console.info(`✓ Heat layer updated: ${points.length} trip points · ${heatWindow}`);
  }, [points, heatWindow]);

  return null;
}

interface MobilityMapProps {
  /** Active jurisdiction. Only this region's geometry is loaded. */
  region: RegionId;
  city: CityDensity | null;
  district: District | null;
  localityId: string | null;
  districtCount: number;
  stateTrips: number;
  timeline: number;
  playing: boolean;
  trips: TripSummary[];
  heatWindow: HeatWindowId;
  onSelectDistrict: (districtId: string) => void;
  onSelectLocality: (localityId: string | null) => void;
  onBack: () => void;
  onBackToDistrict: () => void;
  onSelectWindow: (window: HeatWindowId) => void;
  onTogglePlay: () => void;
  onScrub: (value: number) => void;
  onReady?: () => void;
}

export function MobilityMap({
  region,
  city,
  district,
  localityId,
  districtCount,
  stateTrips,
  timeline,
  playing,
  trips,
  heatWindow,
  onSelectDistrict,
  onSelectLocality,
  onBack,
  onBackToDistrict,
  onSelectWindow,
  onTogglePlay,
  onScrub,
  onReady,
}: MobilityMapProps) {
  const readyFired = useRef(false);
  const [geoRegion, setGeoRegion] = useState<RegionId>(region);
  const [features, setFeatures] = useState<DistrictFeature[] | null>(() =>
    getDistrictFeatures(region),
  );
  const [geoError, setGeoError] = useState(false);
  // One shared district selection drives the statewide single popup.
  const [selectedDistrictId, setSelectedDistrictId] = useState<string | null>(null);

  // District boundaries are lazy-loaded for the ACTIVE REGION only and cached.
  useEffect(() => {
    if (geoRegion !== region) {
      setGeoRegion(region);
      setFeatures(getDistrictFeatures(region));
      setGeoError(false);
      return;
    }
    if (features && features.length > 0) return;
    let alive = true;
    loadDistrictGeometry(region)
      .then((loaded) => {
        if (alive) setFeatures(loaded);
      })
      .catch(() => {
        if (alive) setGeoError(true);
      });
    return () => {
      alive = false;
    };
  }, [region, geoRegion, features]);

  const geoReady = geoRegion === region && Boolean(features && features.length > 0);
  const districtFeature =
    city && !city.hasLocalityData ? (getDistrictFeature(region, city.districtId) ?? null) : null;

  const inCityView = Boolean(city);

  // Closing the statewide popup when entering a city view or switching region prevents stale popups.
  useEffect(() => {
    if (inCityView) setSelectedDistrictId(null);
  }, [inCityView]);

  useEffect(() => {
    setSelectedDistrictId(null);
  }, [region]);

  // Escape closes the open popup (district or locality).
  useEffect(() => {
    if (!selectedDistrictId && !localityId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSelectedDistrictId(null);
      if (localityId) onSelectLocality(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedDistrictId, localityId, onSelectLocality]);

  const selectedFeature = useMemo(
    () =>
      selectedDistrictId && geoReady && features
        ? (getDistrictFeature(region, selectedDistrictId) ?? null)
        : null,
    [selectedDistrictId, geoReady, features, region],
  );
  const selectedDistrict = useMemo(
    () => (selectedDistrictId ? getDistrictById(region, selectedDistrictId) : null),
    [selectedDistrictId, region],
  );

  const handleDistrictSelect = useCallback((districtId: string | null) => {
    setSelectedDistrictId(districtId);
  }, []);

  const selectedLocality = useMemo(() => {
    if (!city?.hasLocalityData || !localityId) return null;
    const locality = city.localities.find((item) => item.id === localityId) ?? null;
    const feature: LocalityFeature | null = localityFeature(localityId);
    const stats: LocalityDayStats | null = localityDayStats(localityId);
    if (!locality || !feature || !stats) return null;
    return { locality, feature, stats };
  }, [city, localityId]);

  const openLocalityArea = useCallback(
    (id: string) => {
      onSelectLocality(id);
    },
    [onSelectLocality],
  );

  // Keep panning inside the active region (data-driven, not hard-coded).
  const maxBounds = useMemo<[[number, number], [number, number]]>(() => {
    const b = regionBounds(region);
    const padLat = Math.max(0.6, (b.north - b.south) * 0.25);
    const padLng = Math.max(0.6, (b.east - b.west) * 0.25);
    return [
      [b.south - padLat, b.west - padLng],
      [b.north + padLat, b.east + padLng],
    ];
  }, [region]);
  const regionLatLngBounds = useMemo(
    () => boundsToLatLng(regionBounds(region)),
    [region],
  );

  useEffect(() => {
    if (geoError) console.error("GeoJSON load failed: district boundary chunk did not load");
  }, [geoError]);

  useEffect(() => {
    const fallback = window.setTimeout(() => {
      if (readyFired.current) return;
      readyFired.current = true;
      onReady?.();
    }, 2500);
    return () => window.clearTimeout(fallback);
  }, [onReady]);

  const localityName = selectedLocality?.locality.name ?? null;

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
        maxBounds={maxBounds}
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

        <MapController bounds={city?.bounds ?? regionLatLngBounds} />

        {city?.hasLocalityData ? (
          <LocalityLayer
            heatWindow={heatWindow}
            selectedId={localityId}
            onSelect={onSelectLocality}
          />
        ) : city && districtFeature ? (
          <>
            <DistrictOutline feature={districtFeature} />
            <DistrictHeat
              feature={districtFeature}
              districtId={city.districtId}
              trips={trips}
              heatWindow={heatWindow}
            />
          </>
        ) : city ? (
          <DistrictOutline feature={null} />
        ) : geoReady && features ? (
          <DistrictLayer
            region={region}
            features={features}
            selectedId={selectedDistrictId}
            onSelect={handleDistrictSelect}
          />
        ) : null}

        {city?.hasLocalityData && selectedLocality ? (
          <LocalityPopup
            locality={selectedLocality.locality}
            feature={selectedLocality.feature}
            stats={selectedLocality.stats}
            onOpenAreaView={openLocalityArea}
          />
        ) : null}

        {!city && selectedDistrict && selectedFeature ? (
          <DistrictPopup
            district={selectedDistrict}
            feature={selectedFeature}
            onOpenCityView={onSelectDistrict}
          />
        ) : null}

        <ZoomControl position="bottomright" />
        <ScaleControl position="bottomright" imperial={false} maxWidth={90} />
      </MapContainer>

      <div className="pointer-events-none absolute inset-0 z-[500] flex flex-col p-3 pb-10">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col items-start gap-2">
            <MapBreadcrumb
              district={district}
              localityName={localityName}
              onBack={onBack}
              onBackToDistrict={onBackToDistrict}
            />
            <div className="pointer-events-auto flex flex-col items-start gap-2">
              {city ? (
                <TimeFilter
                  window={HEAT_WINDOW_BY_ID[heatWindow]}
                  value={timeline}
                  playing={playing}
                  onSelectWindow={onSelectWindow}
                  onToggle={onTogglePlay}
                  onScrub={onScrub}
                />
              ) : (
                <StateSummary districtCount={districtCount} totalTrips={stateTrips} />
              )}
              {city && !city.hasLocalityData ? (
                <div className="w-[268px] rounded-lg border border-border bg-white px-3 py-2.5 text-[10px] leading-snug text-muted-foreground shadow-card">
                  Official locality boundaries are available for Chennai only. Showing the{" "}
                  {city.name} district boundary and district totals.
                </div>
              ) : null}
            </div>
          </div>

          {city?.hasLocalityData ? (
            <LocalitySearch localities={city.localities} onSelect={onSelectLocality} />
          ) : null}
        </div>

        <div className="mt-auto">
          {city ? (
            <div className="pointer-events-auto w-fit">
              <HeatLegend />
            </div>
          ) : null}
        </div>
      </div>

      {geoError ? (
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
