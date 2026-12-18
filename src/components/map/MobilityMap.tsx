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
  pointInDistrict,
  regionBounds,
  type DistrictFeature,
} from "@/data/geography";
import type { RegionId } from "@/data/regions";
import { HEAT_WINDOW_BY_ID, type HeatWindowId } from "@/data/periods";
import type { CityDensity, District, TripSummary } from "@/data/types";
import {
  buildDistrictHotspots,
  buildLocalityHotspots,
  buildStateHotspots,
  type Hotspot,
} from "@/data/hotspots";
import { findHotspotAt, HOTSPOT_STYLES, type HotspotStyle } from "@/lib/heat";
import {
  localityDayStats,
  localityFeature,
  type LocalityDayStats,
  type LocalityFeature,
} from "@/data/chennai-localities";
import { HotspotLayer } from "./HotspotLayer";
import { DistrictLayer } from "./DistrictLayer";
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

const FRAME_DURATION_S = 0.5;
const FRAME_PADDING = 20;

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
          padding: [FRAME_PADDING, FRAME_PADDING],
          duration: FRAME_DURATION_S,
          easeLinearity: 0.25,
        });

        // Frames can be throttled (background tab, reduced motion). Land on the
        // target view even if the fly animation never receives a frame.
        window.setTimeout(() => {
          if (!map.getContainer().isConnected) return;
          const targetZoom = map.getBoundsZoom(target, false, L.point(FRAME_PADDING, FRAME_PADDING));
          const targetCenter = target.getCenter();
          const remaining = map
            .project(targetCenter, targetZoom)
            .distanceTo(map.project(map.getCenter(), map.getZoom()));
          if (remaining > 4 || Math.abs(map.getZoom() - targetZoom) > 0.01) {
            map.fitBounds(target, { padding: [FRAME_PADDING, FRAME_PADDING], animate: false });
          }
        }, FRAME_DURATION_S * 1000 + 180);
      } else {
        map.invalidateSize({ animate: false });
        map.fitBounds(target, { padding: [FRAME_PADDING, FRAME_PADDING], animate: false });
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

interface MapEventsProps {
  city: CityDensity | null;
  cityFeature: DistrictFeature | null;
  localityOpen: boolean;
  hotspots: readonly Hotspot[];
  hotspotStyle: HotspotStyle;
  onBack: () => void;
  onSelectLocality: (localityId: string | null) => void;
  onCloseLocality: (localityId: string | null) => void;
}

/**
 * Map click rules:
 * - State view: clicks on empty map do nothing.
 * - District view: a click outside the selected district returns to the state.
 * - District view with locality data: a click inside the district closes the popup.
 */
function MapEvents({
  city,
  cityFeature,
  localityOpen,
  hotspots,
  hotspotStyle,
  onBack,
  onSelectLocality,
  onCloseLocality,
}: MapEventsProps) {
  const map = useMap();
  const stateRef = useRef({
    city,
    cityFeature,
    localityOpen,
    hotspots,
    hotspotStyle,
    onBack,
    onSelectLocality,
    onCloseLocality,
  });
  stateRef.current = {
    city,
    cityFeature,
    localityOpen,
    hotspots,
    hotspotStyle,
    onBack,
    onSelectLocality,
    onCloseLocality,
  };

  useEffect(() => {
    const handleClick = (event: L.LeafletMouseEvent) => {
      const target = event.originalEvent?.target as Element | null;
      if (
        target &&
        typeof target.closest === "function" &&
        target.closest(
          ".leaflet-interactive, .district-popup-anchor, .district-popup-card, .leaflet-popup, .leaflet-control, .locality-search",
        )
      ) {
        return;
      }
      const current = stateRef.current;

      // A click on a locality hotspot opens that locality.
      if (current.city?.hasLocalityData && current.hotspots.length > 0) {
        const hit = findHotspotAt(
          map,
          current.hotspots,
          event.containerPoint,
          current.hotspotStyle,
        );
        if (hit && hit.kind === "locality") {
          current.onSelectLocality(hit.id);
          return;
        }
      }

      if (!current.city) return;

      const inside = current.cityFeature
        ? pointInDistrict(current.cityFeature, event.latlng.lng, event.latlng.lat)
        : L.latLngBounds(current.city.bounds).contains(event.latlng);

      if (!inside) current.onBack();
      else if (current.localityOpen) current.onCloseLocality(null);
    };
    map.on("click", handleClick);
    return () => {
      map.off("click", handleClick);
    };
  }, [map]);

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
        weight: 1.6,
        fillColor: "#1D4ED8",
        fillOpacity: 0.03,
      }}
    />
  );
}

interface MobilityMapProps {
  /** Active jurisdiction. Only this region's geometry is loaded. */
  region: RegionId;
  city: CityDensity | null;
  district: District | null;
  districts: District[];
  localityId: string | null;
  districtCount: number;
  stateTrips: number;
  timeline: number;
  playing: boolean;
  trips: TripSummary[];
  heatWindow: HeatWindowId;
  switching?: boolean;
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
  districts,
  localityId,
  districtCount,
  stateTrips,
  timeline,
  playing,
  trips,
  heatWindow,
  switching = false,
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
  const cityFeature = city ? (getDistrictFeature(region, city.districtId) ?? null) : null;
  const districtFeature = city && !city.hasLocalityData ? cityFeature : null;
  const inCityView = Boolean(city);
  const hasLocalityData = Boolean(city?.hasLocalityData);

  // Escape: close the open locality popup first, otherwise return to the state.
  useEffect(() => {
    if (!inCityView) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (localityId) onSelectLocality(null);
      else onBack();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inCityView, localityId, onSelectLocality, onBack]);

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

  // ---- Heatmap data (memoized per scope + time window) ----
  const stateHotspots = useMemo(() => {
    if (!geoReady || !features) return [];
    return buildStateHotspots(features, districts, heatWindow);
  }, [geoReady, features, districts, heatWindow]);

  const localityHotspots = useMemo(
    () => (hasLocalityData ? buildLocalityHotspots(heatWindow) : []),
    [hasLocalityData, heatWindow],
  );

  const districtHotspots = useMemo(() => {
    if (!city || city.hasLocalityData || !districtFeature || !district) return [];
    return buildDistrictHotspots(districts, city.districtId, trips, heatWindow, districtFeature);
  }, [city, district, districtFeature, districts, trips, heatWindow]);

  const visibleHotspots = hasLocalityData
    ? localityHotspots
    : districtHotspots.length > 0
      ? districtHotspots
      : stateHotspots;
  const hotspotStyle = hasLocalityData
    ? HOTSPOT_STYLES.locality
    : city
      ? HOTSPOT_STYLES.district
      : HOTSPOT_STYLES.state;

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
    <div
      className={`relative h-full w-full overflow-hidden bg-[#eef1f5] ${
        switching ? "map-switching" : ""
      }`}
    >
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

        {hasLocalityData ? (
          <>
            <HotspotLayer
              key={`city-${city?.districtId ?? region}`}
              hotspots={localityHotspots}
              style={HOTSPOT_STYLES.locality}
            />
            <LocalityLayer selectedId={localityId} onSelect={onSelectLocality} />
          </>
        ) : city && districtFeature ? (
          <>
            <HotspotLayer
              key={`district-${city.districtId}`}
              hotspots={districtHotspots}
              style={HOTSPOT_STYLES.district}
            />
            <DistrictOutline feature={districtFeature} />
          </>
        ) : city ? (
          <DistrictOutline feature={null} />
        ) : geoReady && features ? (
          <>
            <HotspotLayer
              key={`state-${region}`}
              hotspots={stateHotspots}
              style={HOTSPOT_STYLES.state}
            />
            <DistrictLayer region={region} features={features} onSelect={onSelectDistrict} />
          </>
        ) : null}

        <MapEvents
          city={city}
          cityFeature={cityFeature}
          localityOpen={Boolean(localityId)}
          hotspots={visibleHotspots}
          hotspotStyle={hotspotStyle}
          onBack={onBack}
          onSelectLocality={onSelectLocality}
          onCloseLocality={onSelectLocality}
        />

        {hasLocalityData && selectedLocality ? (
          <LocalityPopup
            locality={selectedLocality.locality}
            feature={selectedLocality.feature}
            stats={selectedLocality.stats}
            onOpenAreaView={openLocalityArea}
          />
        ) : null}

        <ZoomControl position="bottomright" />
        <ScaleControl position="bottomright" imperial={false} maxWidth={90} />
      </MapContainer>

      <div className="pointer-events-none absolute inset-0 z-[500] flex flex-col p-3 pb-10">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col items-start gap-2">
            <MapBreadcrumb
              region={region}
              district={district}
              localityName={localityName}
              onBack={onBack}
              onBackToDistrict={onBackToDistrict}
            />
            <div className="pointer-events-auto flex flex-col items-start gap-2">
              {!city ? (
                <StateSummary districtCount={districtCount} totalTrips={stateTrips} />
              ) : null}
              <TimeFilter
                window={HEAT_WINDOW_BY_ID[heatWindow]}
                value={timeline}
                playing={playing}
                onSelectWindow={onSelectWindow}
                onToggle={onTogglePlay}
                onScrub={onScrub}
              />
              {city && !city.hasLocalityData ? (
                <div className="w-[268px] rounded-lg border border-border bg-white px-3 py-2.5 text-[10px] leading-snug text-muted-foreground shadow-card">
                  Official locality boundaries are available for Chennai only. Showing the{" "}
                  {city.name} district boundary and district totals.
                </div>
              ) : null}
            </div>
          </div>

          {hasLocalityData && city ? (
            <LocalitySearch localities={city.localities} onSelect={onSelectLocality} />
          ) : null}
        </div>

        <div className="mt-auto">
          <div className="pointer-events-auto w-fit">
            <HeatLegend />
          </div>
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

