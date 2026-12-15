import { memo, useCallback, useEffect } from "react";
import { GeoJSON } from "react-leaflet";
import type { Layer, Path } from "leaflet";
import type { Feature, Geometry } from "geojson";
import { DISTRICT_GEOJSON } from "@/data/geography";
import { DISTRICT_BY_ID } from "@/data/districts";
import { districtTooltipHtml } from "./MapTooltip";

const BASE_STYLE = {
  color: "#93A3B8",
  weight: 1,
  fillColor: "#DFE7F1",
  fillOpacity: 0.72,
};

const HOVER_STYLE = {
  color: "#2563EB",
  weight: 1.5,
  fillColor: "#DBEAFE",
  fillOpacity: 0.8,
};

interface DistrictLayerProps {
  onSelect: (districtId: string) => void;
}

/**
 * Statewide district boundaries. Hover highlights in light blue and reveals the
 * district aggregate; clicking drills into the city density view.
 */
export const DistrictLayer = memo(function DistrictLayer({ onSelect }: DistrictLayerProps) {
  useEffect(() => {
    const features = DISTRICT_GEOJSON.features ?? [];
    const districtCount = features.filter((feature) => DISTRICT_BY_ID.has(feature.properties.id)).length;
    console.info(`✓ GeoJSON loaded: ${features.length} features, ${districtCount} districts`);
    if (features.length === 0) console.error("GeoJSON load failed: no district features found");
  }, []);

  const onEachFeature = useCallback(
    (feature: Feature<Geometry, { id: string }>, layer: Layer) => {
      const district = DISTRICT_BY_ID.get(feature.properties.id);
      const path = layer as Path;
      if (!district) return;

      path.bindTooltip(districtTooltipHtml(district), {
        className: "map-tip",
        direction: "top",
        offset: [0, -6],
        opacity: 1,
        sticky: true,
      });

      layer.on({
        mouseover: () => {
          path.setStyle(HOVER_STYLE);
          path.bringToFront();
        },
        mouseout: () => {
          path.setStyle(BASE_STYLE);
        },
        click: () => {
          console.info("✓ District clicked", district.id);
          onSelect(district.id);
        },
      });
    },
    [onSelect],
  );

  return <GeoJSON data={DISTRICT_GEOJSON} style={BASE_STYLE} onEachFeature={onEachFeature} />;
});

export { BASE_STYLE, HOVER_STYLE };
