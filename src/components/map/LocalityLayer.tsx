import { memo, useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { Feature, Geometry } from "geojson";
import {
  CHENNAI_BOUNDS,
  CHENNAI_LOCALITY_BOUNDS,
  CHENNAI_LOCALITY_FEATURES,
} from "@/data/chennai-localities";

interface LocalityLayerProps {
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

/** Outlines only: the circular hotspot heatmap carries the density colour. */
const BASE_STYLE: LocalityStyle = {
  color: "rgba(255, 255, 255, 0.85)",
  weight: 0.9,
  fillColor: "#FFFFFF",
  fillOpacity: 0.01,
};

const HOVER_STYLE: LocalityStyle = {
  color: "#1D4ED8",
  weight: 2,
  fillColor: "#1D4ED8",
  fillOpacity: 0.06,
};

const SELECTED_STYLE: LocalityStyle = {
  color: "#1D4ED8",
  weight: 2.4,
  fillColor: "#1D4ED8",
  fillOpacity: 0.08,
};

function styleFor(mode: "base" | "hover" | "selected"): LocalityStyle {
  if (mode === "selected") return SELECTED_STYLE;
  if (mode === "hover") return HOVER_STYLE;
  return BASE_STYLE;
}

/**
 * Chennai locality click targets.
 *
 * Polygons have no density fill; they are light outlines over the circular
 * Gaussian hotspot heatmap. Layers are created once and reused; only shapes
 * and visibility change. Only polygons inside the viewport stay on the map.
 */
export const LocalityLayer = memo(function LocalityLayer({
  selectedId,
  onSelect,
}: LocalityLayerProps) {
  const map = useMap();
  const layersRef = useRef<Map<string, L.Path>>(new Map());
  const hoveredRef = useRef<string | null>(null);
  const selectedRef = useRef<string | null>(selectedId);
  const previousSelectedRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelect);
  selectedRef.current = selectedId;
  onSelectRef.current = onSelect;

  // Create all locality outlines once.
  useEffect(() => {
    const layers = new Map<string, L.Path>();
    layersRef.current = layers;

    const geo = L.geoJSON(CHENNAI_LOCALITY_FEATURES as unknown as GeoJSON.GeoJsonObject, {
      style: (feature) => {
        const id = (feature?.properties as { id?: string } | undefined)?.id ?? "";
        return styleFor(id === selectedRef.current ? "selected" : "base");
      },
      onEachFeature: (feature: Feature<Geometry, unknown>, layer: L.Layer) => {
        const id = (feature.properties as { id?: string } | null)?.id;
        if (!id) return;
        const path = layer as L.Path;
        layers.set(id, path);

        path.on("mouseover", () => {
          hoveredRef.current = id;
          const el = path.getElement() as SVGElement | null;
          if (el) el.style.cursor = "pointer";
          if (id !== selectedRef.current) path.setStyle(styleFor("hover"));
        });
        path.on("mouseout", () => {
          if (hoveredRef.current === id) hoveredRef.current = null;
          path.setStyle(styleFor(id === selectedRef.current ? "selected" : "base"));
        });
        path.on("click", () => {
          console.info("✓ Locality clicked", id);
          onSelectRef.current(id);
        });
      },
    }).addTo(map);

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

    return () => {
      map.off("moveend zoomend", updateVisibility);
      map.removeLayer(geo);
      layers.clear();
      layersRef.current = new Map();
    };
  }, [map]);

  // Selection change: update only the old and new outlines, and zoom smoothly.
  useEffect(() => {
    const layers = layersRef.current;
    const previous = previousSelectedRef.current;
    if (previous && previous !== selectedId) {
      layers.get(previous)?.setStyle(BASE_STYLE);
    }
    if (hoveredRef.current && hoveredRef.current !== selectedId) {
      layers.get(hoveredRef.current)?.setStyle(BASE_STYLE);
    }
    hoveredRef.current = null;

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (selectedId) {
      const path = layers.get(selectedId);
      if (path) {
        path.setStyle(SELECTED_STYLE);
        if (map.hasLayer(path)) path.bringToFront();
      }
      const bounds = CHENNAI_LOCALITY_BOUNDS.get(selectedId);
      if (bounds) {
        const target = L.latLngBounds([bounds[0][0], bounds[0][1]], [bounds[1][0], bounds[1][1]]);
        if (reduceMotion) {
          map.fitBounds(target, { padding: [48, 48], maxZoom: 13, animate: false });
        } else {
          map.flyToBounds(target, {
            padding: [48, 48],
            maxZoom: 13,
            duration: 0.5,
            easeLinearity: 0.25,
          });
        }
      }
    } else if (previous) {
      // Closing a locality popup returns the camera to the whole city.
      const target = L.latLngBounds(
        [CHENNAI_BOUNDS[0][0], CHENNAI_BOUNDS[0][1]],
        [CHENNAI_BOUNDS[1][0], CHENNAI_BOUNDS[1][1]],
      );
      if (reduceMotion) {
        map.fitBounds(target, { padding: [20, 20], animate: false });
      } else {
        map.flyToBounds(target, { padding: [20, 20], duration: 0.5, easeLinearity: 0.25 });
      }
    }
    previousSelectedRef.current = selectedId;
  }, [selectedId, map]);

  return null;
});
