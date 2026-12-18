import { memo, useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import { HEAT_GRADIENT } from "@/lib/heat";
import { heatLayer, type HeatLayer } from "@/lib/heatLayer";
import type { HeatPoint } from "@/data/hotspots";

interface HotspotLayerProps {
  points: HeatPoint[];
  radius?: number;
  blur?: number;
  max?: number;
  clip?: number[][][][] | null;
}

/**
 * Circular Gaussian hotspot layer (Leaflet.heat canvas).
 *
 * One canvas, no per-point DOM nodes. Hotspots blend smoothly and use the red
 * density ramp only. Mount a new key to cross-fade to another scope.
 */
export const HotspotLayer = memo(function HotspotLayer({
  points,
  radius = 26,
  blur = 22,
  max = 1,
  clip = null,
}: HotspotLayerProps) {
  const map = useMap();
  const layerRef = useRef<HeatLayer | null>(null);
  const initial = useRef({ points, radius, blur, max, clip });

  useEffect(() => {
    const heat = heatLayer(initial.current.points, {
      radius: initial.current.radius,
      blur: initial.current.blur,
      max: initial.current.max,
      maxZoom: 12,
      minOpacity: 0.04,
      gradient: HEAT_GRADIENT,
      clip: initial.current.clip,
      pane: "overlayPane",
    }).addTo(map);
    layerRef.current = heat;
    return () => {
      map.removeLayer(heat);
      layerRef.current = null;
    };
    // Layer options are fixed for the lifetime of this mounted instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    layerRef.current?.setLatLngs(points);
  }, [points]);

  return null;
});
