import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { featureBounds, polygonsOf, type DistrictFeature } from "@/data/geography";
import type { LocalityDayStats } from "@/data/chennai-localities";
import type { LocalityFeature } from "@/data/chennai-localities";
import type { LocalityDensity } from "@/data/types";
import { congestionColor } from "@/lib/heat";
import { formatNumber } from "@/lib/utils";

/** Area centroid of the largest ring in the locality polygon, as [lat, lng]. */
function centroidOf(feature: LocalityFeature): [number, number] {
  let bestLat = 0;
  let bestLng = 0;
  let bestArea = -1;

  for (const polygon of polygonsOf(feature.geometry)) {
    const ring = polygon[0];
    if (!ring || ring.length < 3) continue;
    let twiceArea = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[j] as [number, number];
      const [x2, y2] = ring[i] as [number, number];
      const f = x1 * y2 - x2 * y1;
      twiceArea += f;
      cx += (x1 + x2) * f;
      cy += (y1 + y2) * f;
    }
    const area = Math.abs(twiceArea) / 2;
    if (area > bestArea && Math.abs(twiceArea) > 1e-12) {
      bestArea = area;
      bestLat = cy / (3 * twiceArea);
      bestLng = cx / (3 * twiceArea);
    }
  }

  if (bestArea > 0) return [bestLat, bestLng];
  const b = featureBounds(feature as unknown as DistrictFeature);
  return [(b.south + b.north) / 2, (b.west + b.east) / 2];
}

interface LocalityPopupProps {
  locality: LocalityDensity;
  feature: LocalityFeature;
  stats: LocalityDayStats;
  onOpenAreaView: (localityId: string) => void;
}

/**
 * The one and only locality popup.
 * Shows the locality name (never a ward number) and its traffic totals.
 */
export function LocalityPopup({ locality, feature, stats, onOpenAreaView }: LocalityPopupProps) {
  const map = useMap();
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const anchor = useMemo<[number, number]>(() => centroidOf(feature), [feature]);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el) return;

    const place = () => {
      const point = map.latLngToContainerPoint(L.latLng(anchor[0], anchor[1]));
      el.style.left = `${Math.round(point.x)}px`;
      el.style.top = `${Math.round(point.y)}px`;
    };
    place();

    map.on("move zoom viewreset resize", place);
    L.DomEvent.disableClickPropagation(el);
    L.DomEvent.disableScrollPropagation(el);

    return () => {
      map.off("move zoom viewreset resize", place);
    };
  }, [map, anchor]);

  return createPortal(
    <div ref={anchorRef} className="district-popup-anchor">
      <div
        key={locality.id}
        className="district-popup-card"
        role="dialog"
        aria-label={`${locality.name} locality details`}
      >
        <div className="district-popup-head">
          <h3 className="district-popup-title">{locality.name}</h3>
          <span className="district-popup-meta">Locality</span>
        </div>

        <dl className="district-popup-grid">
          <div>
            <dt>Trips Today</dt>
            <dd>{formatNumber(stats.tripsToday)}</dd>
          </div>
          <div>
            <dt>Congestion</dt>
            <dd>
              <i
                className="district-popup-dot"
                style={{ background: congestionColor(stats.congestion) }}
              />
              {stats.congestion}
              <span className="district-popup-unit">/100</span>
            </dd>
          </div>
          <div>
            <dt>Average Speed</dt>
            <dd>
              {stats.avgSpeed}
              <span className="district-popup-unit">km/h</span>
            </dd>
          </div>
        </dl>

        <button
          type="button"
          className="district-popup-link"
          onClick={() => onOpenAreaView(locality.id)}
        >
          Click to open area view <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>,
    map.getContainer(),
  );
}
