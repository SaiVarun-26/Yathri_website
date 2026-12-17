import { useEffect, useMemo, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { Feature, Geometry } from "geojson";
import {
  GCC_WARD_FEATURES,
  GCC_ZONE_FEATURES,
  GCC_ZONES,
  GCC_WARD_BY_NO,
  zoneScopeSeries,
  zoneWards,
} from "@/data/chennai-gcc";
import { polygonsOf } from "@/data/geography";
import type { HeatWindowId, PeriodId } from "@/data/periods";
import type { TripSummary } from "@/data/types";
import { buildHeatPoints } from "@/data/trips";
import { HEAT_GRADIENT } from "@/lib/heat";
import { heatLayer, type HeatLayer } from "@/lib/heatLayer";
import { wardTooltipHtml, zoneTooltipHtml } from "./MapTooltip";

interface ChennaiLayerProps {
  trips: TripSummary[];
  heatWindow: HeatWindowId;
  period: PeriodId;
  selectedWard: number | null;
  selectedZone: string | null;
  onSelectWard: (ward: number) => void;
  onSelectZone: (zoneId: string) => void;
}

const WARD_BASE = {
  color: "rgba(51, 65, 85, 0.55)",
  weight: 0.8,
  fillColor: "#2563EB",
  fillOpacity: 0.01,
};

const WARD_HOVER = {
  color: "#2563EB",
  weight: 1.6,
  fillColor: "#2563EB",
  fillOpacity: 0.08,
};

const WARD_SELECTED = {
  color: "#1D4ED8",
  weight: 2.2,
  fillColor: "#2563EB",
  fillOpacity: 0.1,
};

const ZONE_OUTLINE = {
  color: "#334155",
  weight: 2,
  opacity: 0.85,
  fill: false,
};

// GCC zone polygons form the corporation outline; the heat canvas is masked to
// them, so density never spills into neighbouring districts.
const GCC_CLIP: number[][][][] = GCC_ZONE_FEATURES.features.map((feature) =>
  polygonsOf(feature.geometry).map((polygon) =>
    polygon.map((ring) =>
      (ring as number[][]).map(([lng, lat]) => [lat, lng] as [number, number]),
    ),
  ),
).flat();

/**
 * Greater Chennai Corporation map layer.
 *
 * - One canvas heat layer: every trip summary adds density (Leaflet.heat
 *   style), clipped to the GCC boundary. No grid squares, no heat circles.
 * - 200 real GCC ward polygons with hover tooltips and click-to-zoom.
 * - 15 real GCC zone boundaries with clickable labels.
 */
export function ChennaiLayer({
  trips,
  heatWindow,
  period,
  selectedWard,
  selectedZone,
  onSelectWard,
  onSelectZone,
}: ChennaiLayerProps) {
  const map = useMap();

  const heatLayerRef = useRef<HeatLayer | null>(null);
  const wardLayerRef = useRef<L.GeoJSON | null>(null);
  const zoneLayerRef = useRef<L.GeoJSON | null>(null);
  const zoneMarkersRef = useRef<Map<string, L.Marker>>(new Map());

  const selectedWardRef = useRef(selectedWard);
  selectedWardRef.current = selectedWard;
  const onSelectWardRef = useRef(onSelectWard);
  onSelectWardRef.current = onSelectWard;
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;

  const heatPoints = useMemo(
    () => buildHeatPoints(trips, heatWindow, "chennai"),
    [trips, heatWindow],
  );

  // Create layers once; time, trips and selection only update them.
  useEffect(() => {
    const heat = heatLayer(heatPoints, {
      radius: 14,
      blur: 12,
      max: 24,
      maxZoom: 11,
      minOpacity: 0.02,
      gradient: HEAT_GRADIENT,
      clip: GCC_CLIP,
      pane: "overlayPane",
    }).addTo(map);
    heatLayerRef.current = heat;

    const wardLayer = L.geoJSON(GCC_WARD_FEATURES as unknown as GeoJSON.GeoJsonObject, {
      style: (feature) => {
        const wardNo = (feature?.properties as { ward: number } | undefined)?.ward;
        return wardNo === selectedWardRef.current ? WARD_SELECTED : WARD_BASE;
      },
      onEachFeature: (feature, layer) => {
        const wardNo = (feature.properties as { ward: number }).ward;
        const path = layer as L.Path;
        path.bindTooltip("", {
          className: "map-tip",
          direction: "top",
          offset: [0, -6],
          opacity: 1,
          sticky: true,
        });
        path.on({
          mouseover: () => {
            path.setStyle(wardNo === selectedWardRef.current ? WARD_SELECTED : WARD_HOVER);
          },
          mouseout: () => {
            path.setStyle(wardNo === selectedWardRef.current ? WARD_SELECTED : WARD_BASE);
          },
          click: () => {
            console.info("✓ Ward clicked", wardNo);
            onSelectWardRef.current(wardNo);
          },
        });
      },
    }).addTo(map);
    wardLayerRef.current = wardLayer;

    const zoneLayer = L.geoJSON(GCC_ZONE_FEATURES as unknown as GeoJSON.GeoJsonObject, {
      interactive: false,
      style: () => ZONE_OUTLINE,
    }).addTo(map);
    zoneLayerRef.current = zoneLayer;

    const markers = new Map<string, L.Marker>();
    for (const zone of GCC_ZONES) {
      const marker = L.marker(zone.labelAt, {
        icon: L.divIcon({
          className: "zone-label-anchor",
          html: `<button type="button" class="zone-label zone-label--zone" data-zone="${zone.zoneId}">${zone.zoneId} · ${zone.name}</button>`,
          iconSize: [0, 0],
        }),
        interactive: true,
        keyboard: false,
        zIndexOffset: 300,
      }).addTo(map);
      marker.bindTooltip("", {
        className: "map-tip",
        direction: "top",
        offset: [0, -6],
        opacity: 1,
      });
      marker.on("click", () => {
        console.info("✓ Zone clicked", zone.zoneId, zone.name);
        onSelectZoneRef.current(zone.zoneId);
      });
      markers.set(zone.zoneId, marker);
    }
    zoneMarkersRef.current = markers;

    console.info(
      `✓ GCC layers loaded: ${GCC_WARD_FEATURES.features.length} wards, ${GCC_ZONE_FEATURES.features.length} zones, heat layer ready`,
    );

    return () => {
      map.removeLayer(heat);
      map.removeLayer(wardLayer);
      map.removeLayer(zoneLayer);
      markers.forEach((marker) => map.removeLayer(marker));
      heatLayerRef.current = null;
      wardLayerRef.current = null;
      zoneLayerRef.current = null;
      zoneMarkersRef.current = new Map();
    };
    // Heat points are applied by the update effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  // Regenerate the density field when trips or the selected time window change.
  useEffect(() => {
    const heat = heatLayerRef.current;
    if (!heat) return;
    heat.setLatLngs(heatPoints);
    console.info(`✓ Heat layer updated: ${heatPoints.length} trip points · ${heatWindow}`);
  }, [heatPoints, heatWindow]);

  // Ward tooltips and zone tooltips follow the selected time window.
  useEffect(() => {
    const wardLayer = wardLayerRef.current;
    if (wardLayer) {
      wardLayer.eachLayer((layer) => {
        const feature = (layer as L.Path & { feature?: Feature<Geometry, { ward: number }> }).feature;
        const ward = feature ? GCC_WARD_BY_NO.get(feature.properties.ward) : undefined;
        if (ward) (layer as L.Path).setTooltipContent(wardTooltipHtml(ward, period));
      });
    }

    for (const zone of GCC_ZONES) {
      const marker = zoneMarkersRef.current.get(zone.zoneId);
      const series = zoneScopeSeries(zone.zoneId);
      if (!marker || !series) continue;
      marker.setTooltipContent(zoneTooltipHtml(zone, series[period], zoneWards(zone.zoneId).length));
    }

    // Selection highlight for zone labels.
    for (const zone of GCC_ZONES) {
      const marker = zoneMarkersRef.current.get(zone.zoneId);
      const element = marker?.getElement();
      const button = element?.querySelector("button");
      button?.classList.toggle("is-selected", zone.zoneId === selectedZone);
    }
  }, [period, selectedZone]);

  // Highlight the selected ward.
  useEffect(() => {
    const wardLayer = wardLayerRef.current;
    if (!wardLayer) return;
    wardLayer.eachLayer((layer) => {
      const feature = (layer as L.Path & { feature?: Feature<Geometry, { ward: number }> }).feature;
      const wardNo = feature?.properties.ward;
      if (wardNo === undefined) return;
      const path = layer as L.Path;
      const isSelected = wardNo === selectedWard;
      path.setStyle(isSelected ? WARD_SELECTED : WARD_BASE);
      if (isSelected) path.bringToFront();
    });
  }, [selectedWard]);

  return null;
}
