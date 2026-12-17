import { memo, useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { Feature, Geometry } from "geojson";
import { featureBounds, type DistrictFeature } from "@/data/geography";
import type { RegionId } from "@/data/regions";

/** Resting style for every district polygon. */
const BASE_STYLE: L.PathOptions = {
  color: "#93A3B8",
  weight: 1,
  fillColor: "#DFE7F1",
  fillOpacity: 0.72,
};

/** Hover: darker fill, stronger border. */
const HOVER_STYLE: L.PathOptions = {
  color: "#1D4ED8",
  weight: 2.2,
  fillColor: "#C7D9F0",
  fillOpacity: 0.86,
};

/** Selected district: stays highlighted while its popup is open. */
const SELECTED_STYLE: L.PathOptions = {
  color: "#1D4ED8",
  weight: 2.6,
  fillColor: "#B4CEEE",
  fillOpacity: 0.9,
};

interface DistrictLayerProps {
  region: RegionId;
  features: DistrictFeature[];
  selectedId: string | null;
  /** null = click on empty map (close the popup). */
  onSelect: (districtId: string | null) => void;
}

/**
 * Statewide district boundaries.
 *
 * Polygons are created once per region and are not re-rendered by React.
 * Hover and selection change only the affected Leaflet path style.
 * There is no per-district tooltip; the single popup lives in MobilityMap.
 */
export const DistrictLayer = memo(function DistrictLayer({
  region,
  features,
  selectedId,
  onSelect,
}: DistrictLayerProps) {
  const map = useMap();
  const layersRef = useRef<Map<string, L.Path>>(new Map());
  const previousSelectedRef = useRef<string | null>(null);
  const hoveredRef = useRef<string | null>(null);
  const selectedRef = useRef<string | null>(selectedId);
  const onSelectRef = useRef(onSelect);
  selectedRef.current = selectedId;
  onSelectRef.current = onSelect;

  // Create the polygon layer once per region/feature set.
  useEffect(() => {
    const layers = new Map<string, L.Path>();
    layersRef.current = layers;
    previousSelectedRef.current = null;

    const geo = L.geoJSON(features as unknown as GeoJSON.GeoJsonObject, {
      style: () => BASE_STYLE,
      onEachFeature: (feature: Feature<Geometry, unknown>, layer: L.Layer) => {
        const id = (feature.properties as { id?: string } | null)?.id;
        if (!id) return;
        const path = layer as L.Path;
        layers.set(id, path);

        path.on("mouseover", () => {
          hoveredRef.current = id;
          const el = path.getElement() as SVGElement | null;
          if (el) el.style.cursor = "pointer";
          if (id !== selectedRef.current) path.setStyle(HOVER_STYLE);
        });
        path.on("mouseout", () => {
          if (hoveredRef.current === id) hoveredRef.current = null;
          path.setStyle(id === selectedRef.current ? SELECTED_STYLE : BASE_STYLE);
        });
        path.on("click", () => {
          console.info("✓ District clicked", id);
          // Clear any hover highlight before the zoom so no stale hover remains.
          if (hoveredRef.current && hoveredRef.current !== id) {
            layers.get(hoveredRef.current)?.setStyle(BASE_STYLE);
          }
          hoveredRef.current = null;
          const bounds = featureBounds(feature as unknown as DistrictFeature);
          const target = L.latLngBounds(
            [bounds.south, bounds.west],
            [bounds.north, bounds.east],
          );
          const reduceMotion =
            typeof window.matchMedia === "function" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          if (reduceMotion) {
            map.fitBounds(target, { padding: [48, 48], maxZoom: 10, animate: false });
          } else {
            map.flyToBounds(target, {
              padding: [48, 48],
              maxZoom: 10,
              duration: 0.75,
              easeLinearity: 0.25,
            });
          }
          onSelectRef.current(id);
        });
      },
    }).addTo(map);

    // Clicking the map away from every polygon closes the popup.
    const handleMapClick = (event: L.LeafletMouseEvent) => {
      const target = event.originalEvent?.target as Element | null;
      if (
        target &&
        typeof target.closest === "function" &&
        target.closest(
          ".leaflet-interactive, .district-popup-anchor, .district-popup-card, .leaflet-popup, .leaflet-control",
        )
      ) {
        return;
      }
      onSelectRef.current(null);
    };
    map.on("click", handleMapClick);

    return () => {
      map.off("click", handleMapClick);
      map.removeLayer(geo);
      layers.clear();
      layersRef.current = new Map();
    };
  }, [map, features, region]);

  // Update only the previously selected and the newly selected polygon.
  useEffect(() => {
    const layers = layersRef.current;
    const previous = previousSelectedRef.current;
    if (previous && previous !== selectedId) {
      layers.get(previous)?.setStyle(BASE_STYLE);
    }
    // Drop any leftover hover style on another polygon.
    if (hoveredRef.current && hoveredRef.current !== selectedId) {
      layers.get(hoveredRef.current)?.setStyle(BASE_STYLE);
    }
    hoveredRef.current = null;
    if (selectedId) {
      const path = layers.get(selectedId);
      if (path) {
        path.setStyle(SELECTED_STYLE);
        path.bringToFront();
        const el = path.getElement() as SVGElement | null;
        if (el) el.style.cursor = "pointer";
      }
    }
    previousSelectedRef.current = selectedId;
  }, [selectedId, features]);

  return null;
});

export { BASE_STYLE, HOVER_STYLE, SELECTED_STYLE };
