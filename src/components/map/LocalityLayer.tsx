import { memo, useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { Feature, Geometry } from "geojson";
import {
  CHENNAI_LOCALITY_BOUNDS,
  CHENNAI_LOCALITY_FEATURES,
  localityHeatByWindow,
} from "@/data/chennai-localities";
import type { HeatWindowId } from "@/data/periods";
import { heatFillColor } from "@/lib/heat";

interface LocalityLayerProps {
  heatWindow: HeatWindowId;
  selectedId: string | null;
  /** null = click on empty map (close the popup). */
  onSelect: (localityId: string | null) => void;
}

interface LocalityStyle {
  color: string;
  weight: number;
  fillColor: string;
  fillOpacity: number;
}

function styleFor(
  id: string,
  heat: Map<string, number>,
  mode: "base" | "hover" | "selected",
): LocalityStyle {
  const density = heat.get(id) ?? 0;
  const fillColor = heatFillColor(density);
  if (mode === "selected") {
    return { color: "#1D4ED8", weight: 2.6, fillColor, fillOpacity: 0.88 };
  }
  if (mode === "hover") {
    return { color: "#1D4ED8", weight: 2.2, fillColor, fillOpacity: 0.84 };
  }
  return { color: "#FFFFFF", weight: 0.9, fillColor, fillOpacity: 0.7 };
}

/**
 * Chennai locality (neighbourhood) choropleth.
 *
 * Every locality polygon gets ONE fill colour from the aggregated trip heat of
 * that locality. There are no ward polygons, no point blobs and no grid.
 * Layers are created once and reused; only styles and visibility change.
 */
export const LocalityLayer = memo(function LocalityLayer({
  heatWindow,
  selectedId,
  onSelect,
}: LocalityLayerProps) {
  const map = useMap();
  const layersRef = useRef<Map<string, L.Path>>(new Map());
  const heatRef = useRef<Map<string, number>>(localityHeatByWindow(heatWindow));
  const hoveredRef = useRef<string | null>(null);
  const selectedRef = useRef<string | null>(selectedId);
  const previousSelectedRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelect);
  selectedRef.current = selectedId;
  onSelectRef.current = onSelect;

  // Create all locality polygons once.
  useEffect(() => {
    const layers = new Map<string, L.Path>();
    layersRef.current = layers;
    const heat = heatRef.current;

    const geo = L.geoJSON(CHENNAI_LOCALITY_FEATURES as unknown as GeoJSON.GeoJsonObject, {
      style: (feature) => {
        const id = (feature?.properties as { id?: string } | undefined)?.id ?? "";
        return styleFor(id, heat, id === selectedRef.current ? "selected" : "base");
      },
      onEachFeature: (feature: Feature<Geometry, unknown>, layer: L.Layer) => {
        const id = (feature.properties as { id?: string } | null)?.id;
        if (!id) return;
        const path = layer as L.Path;
        path.getElement()?.classList.add("locality-path");
        layers.set(id, path);

        path.on("mouseover", () => {
          hoveredRef.current = id;
          const el = path.getElement() as SVGElement | null;
          if (el) el.style.cursor = "pointer";
          if (id !== selectedRef.current) path.setStyle(styleFor(id, heatRef.current, "hover"));
        });
        path.on("mouseout", () => {
          if (hoveredRef.current === id) hoveredRef.current = null;
          path.setStyle(
            styleFor(id, heatRef.current, id === selectedRef.current ? "selected" : "base"),
          );
        });
        path.on("click", () => {
          console.info("✓ Locality clicked", id);
          onSelectRef.current(id);
        });
      },
    }).addTo(map);

    // Mark paths with the animation class after Leaflet creates the SVG elements.
    for (const path of layers.values()) {
      path.getElement()?.classList.add("locality-path");
    }

    // Render only polygons that intersect the visible map.
    const updateVisibility = () => {
      const view = map.getBounds();
      for (const [id, path] of layers) {
        const bounds = CHENNAI_LOCALITY_BOUNDS.get(id);
        if (!bounds) continue;
        const visible = view.intersects(
          L.latLngBounds([bounds[0][0], bounds[0][1]], [bounds[1][0], bounds[1][1]]),
        );
        const onMap = map.hasLayer(path);
        if (visible && !onMap) map.addLayer(path);
        else if (!visible && onMap) map.removeLayer(path);
      }
    };
    map.on("moveend zoomend", updateVisibility);
    updateVisibility();

    // Clicking the map away from every locality closes the popup.
    const handleMapClick = (event: L.LeafletMouseEvent) => {
      const target = event.originalEvent?.target as Element | null;
      if (
        target &&
        typeof target.closest === "function" &&
        target.closest(
          ".leaflet-interactive, .district-popup-anchor, .district-popup-card, .leaflet-control",
        )
      ) {
        return;
      }
      onSelectRef.current(null);
    };
    map.on("click", handleMapClick);

    return () => {
      map.off("moveend zoomend", updateVisibility);
      map.off("click", handleMapClick);
      map.removeLayer(geo);
      layers.clear();
      layersRef.current = new Map();
    };
  }, [map]);

  // Update every polygon when the time window changes.
  useEffect(() => {
    const nextHeat = localityHeatByWindow(heatWindow);
    heatRef.current = nextHeat;
    for (const [id, path] of layersRef.current) {
      const mode = id === selectedId ? "selected" : id === hoveredRef.current ? "hover" : "base";
      path.setStyle(styleFor(id, nextHeat, mode));
    }
  }, [heatWindow, selectedId]);

  // Selection change: update only the old and new polygons, and zoom smoothly.
  useEffect(() => {
    const layers = layersRef.current;
    const heat = heatRef.current;
    const previous = previousSelectedRef.current;
    if (previous && previous !== selectedId) {
      const prevPath = layers.get(previous);
      if (prevPath) prevPath.setStyle(styleFor(previous, heat, "base"));
    }
    if (hoveredRef.current && hoveredRef.current !== selectedId) {
      const hoveredPath = layers.get(hoveredRef.current);
      if (hoveredPath) hoveredPath.setStyle(styleFor(hoveredRef.current, heat, "base"));
    }
    hoveredRef.current = null;

    if (selectedId) {
      const path = layers.get(selectedId);
      if (path) {
        path.setStyle(styleFor(selectedId, heat, "selected"));
        if (map.hasLayer(path)) path.bringToFront();
      }
      const bounds = CHENNAI_LOCALITY_BOUNDS.get(selectedId);
      if (bounds) {
        const target = L.latLngBounds([bounds[0][0], bounds[0][1]], [bounds[1][0], bounds[1][1]]);
        const reduceMotion =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduceMotion) {
          map.fitBounds(target, { padding: [48, 48], maxZoom: 13, animate: false });
        } else {
          map.flyToBounds(target, {
            padding: [48, 48],
            maxZoom: 13,
            duration: 0.8,
            easeLinearity: 0.25,
          });
        }
      }
    }
    previousSelectedRef.current = selectedId;
  }, [selectedId, map]);

  return null;
});
