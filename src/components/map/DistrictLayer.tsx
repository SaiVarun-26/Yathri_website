import { memo, useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { Feature, Geometry } from "geojson";
import type { DistrictFeature } from "@/data/geography";
import type { RegionId } from "@/data/regions";

/** Resting style: light outline only, so the hotspot heatmap stays visible. */
const BASE_STYLE: L.PathOptions = {
  color: "#8A99AD",
  weight: 1.1,
  fillColor: "#FFFFFF",
  fillOpacity: 0.01,
};

/** Hover: clear blue outline and faint fill. */
const HOVER_STYLE: L.PathOptions = {
  color: "#1D4ED8",
  weight: 2,
  fillColor: "#1D4ED8",
  fillOpacity: 0.05,
};

interface DistrictLayerProps {
  region: RegionId;
  features: DistrictFeature[];
  /** One click selects the district and opens its district view. */
  onSelect: (districtId: string) => void;
}

/**
 * Statewide district boundaries on top of the hotspot heatmap.
 *
 * Polygons are created once per region and are not re-rendered by React.
 * Hover changes only the affected Leaflet path style. A click selects the
 * district immediately; the map controller animates the zoom.
 */
export const DistrictLayer = memo(function DistrictLayer({
  region,
  features,
  onSelect,
}: DistrictLayerProps) {
  const map = useMap();
  const layersRef = useRef<Map<string, L.Path>>(new Map());
  const hoveredRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const layers = new Map<string, L.Path>();
    layersRef.current = layers;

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
          path.setStyle(HOVER_STYLE);
        });
        path.on("mouseout", () => {
          if (hoveredRef.current === id) hoveredRef.current = null;
          path.setStyle(BASE_STYLE);
        });
        path.on("click", () => {
          console.info("✓ District clicked", id);
          onSelectRef.current(id);
        });
      },
    }).addTo(map);

    return () => {
      map.removeLayer(geo);
      layers.clear();
      layersRef.current = new Map();
    };
  }, [map, features, region]);

  return null;
});

export { BASE_STYLE, HOVER_STYLE };
