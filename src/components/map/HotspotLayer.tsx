import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";
import L from "leaflet";
import {
  findHotspotAt,
  hotspotCssColor,
  type HotspotStyle,
} from "@/lib/heat";
import { hotspotLayer, type HotspotCanvasLayer } from "@/lib/heatLayer";
import type { Hotspot } from "@/data/hotspots";
import { formatNumber } from "@/lib/utils";

interface HotspotLayerProps {
  hotspots: Hotspot[];
  style: HotspotStyle;
  /** Show the hover card and pointer cursor on hotspots. */
  interactive?: boolean;
}

/**
 * Individual circular hotspots drawn on one canvas.
 *
 * Hovering a circle shows one small card with the locality name, traffic
 * score, trips today, and average speed. Mount a new key to cross-fade to
 * another scope.
 */
export const HotspotLayer = memo(function HotspotLayer({
  hotspots,
  style,
  interactive = true,
}: HotspotLayerProps) {
  const map = useMap();
  const layerRef = useRef<HotspotCanvasLayer | null>(null);
  const hotspotsRef = useRef(hotspots);
  hotspotsRef.current = hotspots;
  const styleRef = useRef(style);
  styleRef.current = style;

  const [hover, setHover] = useState<Hotspot | null>(null);
  const hoverRef = useRef<Hotspot | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);

  // Create the canvas layer once for this mounted scope.
  useEffect(() => {
    const layer = hotspotLayer(hotspotsRef.current, {
      style: styleRef.current,
      transitionMs: 420,
      pane: "overlayPane",
    }).addTo(map);
    layerRef.current = layer;
    return () => {
      map.removeLayer(layer);
      layerRef.current = null;
      map.getContainer().style.cursor = "";
    };
  }, [map]);

  // Traffic or time-window change: circles ease to their new size and colour.
  useEffect(() => {
    layerRef.current?.setHotspots(hotspots);

    const current = hoverRef.current;
    if (current) {
      const next = hotspots.find((item) => item.id === current.id) ?? null;
      if (next !== current) {
        hoverRef.current = next;
        setHover(next);
        if (!next) map.getContainer().style.cursor = "";
      }
    }
  }, [hotspots, map]);

  // Hit-test the circles on mouse move (canvas itself stays click-through).
  useEffect(() => {
    if (!interactive) return;
    const container = map.getContainer();

    const onMove = (event: L.LeafletMouseEvent) => {
      const hit = findHotspotAt(map, hotspotsRef.current, event.containerPoint, styleRef.current);
      const previous = hoverRef.current;
      if (hit?.id === previous?.id) return;
      hoverRef.current = hit ?? null;
      setHover(hit ?? null);
      container.style.cursor = hit ? "pointer" : "";
    };

    const onLeave = () => {
      if (!hoverRef.current) return;
      hoverRef.current = null;
      setHover(null);
      container.style.cursor = "";
    };

    map.on("mousemove", onMove);
    container.addEventListener("mouseleave", onLeave);
    return () => {
      map.off("mousemove", onMove);
      container.removeEventListener("mouseleave", onLeave);
    };
  }, [map, interactive]);

  // Keep the hover card anchored above its circle while the map moves.
  useEffect(() => {
    if (!hover) return;
    const el = anchorRef.current;
    if (!el) return;

    const place = () => {
      const point = map.latLngToContainerPoint(L.latLng(hover.lat, hover.lng));
      el.style.left = `${Math.round(point.x)}px`;
      el.style.top = `${Math.round(point.y)}px`;
    };
    place();
    map.on("move zoom viewreset resize", place);
    return () => {
      map.off("move zoom viewreset resize", place);
    };
  }, [map, hover]);

  if (!hover) return null;

  const speed =
    hover.avgSpeed % 1 === 0 ? String(hover.avgSpeed) : hover.avgSpeed.toFixed(1);

  return createPortal(
    <div ref={anchorRef} className="hotspot-tip-anchor">
      <div className="district-popup-card hotspot-tip-card" role="tooltip">
        <div className="district-popup-head">
          <h3 className="district-popup-title">{hover.name}</h3>
          <span className="district-popup-meta">
            {hover.kind === "locality" ? "Locality" : "District"}
          </span>
        </div>

        <dl className="district-popup-grid">
          <div>
            <dt>Traffic Score</dt>
            <dd>
              <i
                className="district-popup-dot"
                style={{ background: hotspotCssColor(hover.intensity) }}
              />
              {Math.round(hover.trafficScore)}
              <span className="district-popup-unit">/100</span>
            </dd>
          </div>
          <div>
            <dt>Trips Today</dt>
            <dd>{formatNumber(hover.tripsToday)}</dd>
          </div>
          <div>
            <dt>Average Speed</dt>
            <dd>
              {speed}
              <span className="district-popup-unit">km/h</span>
            </dd>
          </div>
        </dl>
      </div>
    </div>,
    map.getContainer(),
  );
});
