import { useEffect, useMemo, useRef } from "react";
import { Marker, useMap } from "react-leaflet";
import L from "leaflet";
import type { CityDensity, HeatZone } from "@/data/types";
import type { PeriodId } from "@/data/periods";
import { heatStyle, sampleZone } from "@/lib/heat";
import { zoneTooltipHtml } from "./MapTooltip";

function peakDensity(zone: HeatZone): number {
  return Math.max(...Object.values(zone.series).map((sample) => sample.density));
}

interface HeatmapLayerProps {
  city: CityDensity;
  timeline: number;
  period: PeriodId;
}

/**
 * Density heatmap built from semi-transparent circles, one per anonymous
 * aggregation zone. Circles fade, drift and resize as the timeline moves.
 * No routes, vehicle traces or individual movements are drawn.
 *
 * The circles are Leaflet layers updated imperatively so a moving timeline
 * does not re-render a hundred React markers per frame.
 */
export function HeatmapLayer({ city, timeline, period }: HeatmapLayerProps) {
  const map = useMap();
  const markers = useRef<Map<string, L.CircleMarker>>(new Map());
  const loggedFor = useRef<string | null>(null);

  // Denser zones render on top so clusters read correctly.
  const ordered = useMemo(
    () => [...city.zones].sort((a, b) => peakDensity(a) - peakDensity(b)),
    [city],
  );

  useEffect(() => {
    const group = L.layerGroup().addTo(map);
    const created = new Map<string, L.CircleMarker>();

    for (const zone of ordered) {
      const marker = L.circleMarker([zone.lat, zone.lng], {
        radius: 10,
        stroke: false,
        fillColor: "#F08A45",
        fillOpacity: 0.3,
        interactive: Boolean(zone.name),
        bubblingMouseEvents: false,
      });

      if (zone.name) {
        marker.bindTooltip("", {
          className: "map-tip",
          direction: "top",
          offset: [0, -4],
          opacity: 1,
        });
      }

      marker.addTo(group);
      created.set(zone.id, marker);
    }

    markers.current = created;

    return () => {
      group.remove();
      markers.current.clear();
    };
  }, [map, ordered]);

  useEffect(() => {
    for (const zone of ordered) {
      const marker = markers.current.get(zone.id);
      if (!marker) continue;

      const sample = sampleZone(zone, timeline);
      const style = heatStyle(sample.density);

      marker.setLatLng([sample.lat, sample.lng]);
      marker.setRadius(style.radius);
      marker.setStyle({ fillColor: style.color, fillOpacity: style.opacity });
    }

    if (loggedFor.current !== city.districtId) {
      loggedFor.current = city.districtId;
      const valid = ordered.filter((zone) => Number.isFinite(zone.lat) && Number.isFinite(zone.lng)).length;
      const first = ordered[0];
      if (first) {
        const sample = sampleZone(first, timeline);
        const style = heatStyle(sample.density);
        console.info(
          `✓ Heatmap loaded: ${ordered.length} circles, ${valid} with valid coordinates`,
          { radius: style.radius.toFixed(1), opacity: style.opacity.toFixed(2) },
        );
      } else {
        console.error(`Heatmap has no zones for ${city.districtId}`);
      }
    }
  }, [timeline, ordered, city.districtId]);

  useEffect(() => {
    for (const zone of ordered) {
      if (!zone.name) continue;
      markers.current.get(zone.id)?.setTooltipContent(zoneTooltipHtml(zone, period));
    }
  }, [period, ordered]);

  const labels = useMemo(
    () =>
      city.zones
        .filter((zone): zone is HeatZone & { name: string } => Boolean(zone.name))
        .map((zone) => ({
          id: zone.id,
          position: [zone.lat, zone.lng] as [number, number],
          icon: L.divIcon({
            className: "zone-label-anchor",
            html: `<span class="zone-label">${zone.name}</span>`,
            iconSize: [0, 0],
          }),
        })),
    [city],
  );

  return (
    <>
      {labels.map((label) => (
        <Marker
          key={label.id}
          position={label.position}
          icon={label.icon}
          interactive={false}
          keyboard={false}
          zIndexOffset={200}
        />
      ))}
    </>
  );
}
