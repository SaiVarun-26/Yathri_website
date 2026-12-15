import type { PeriodId } from "@/data/periods";
import type { District, HeatZone } from "@/data/types";
import { congestionColor } from "@/lib/heat";
import { formatNumber } from "@/lib/utils";

function scoreDot(score: number): string {
  return `<i class="map-tip-dot" style="background:${congestionColor(score)}"></i>`;
}

/** Hover card for a district in the statewide boundary view. */
export function districtTooltipHtml(district: District): string {
  return `
    <div class="map-tip-body">
      <div class="map-tip-head">
        <span class="map-tip-title">${district.name}</span>
        <span class="map-tip-meta">District</span>
      </div>
      <dl class="map-tip-grid">
        <div><dt>Trips today</dt><dd>${formatNumber(district.tripsToday)}</dd></div>
        <div><dt>Congestion</dt><dd>${scoreDot(district.congestion)}${district.congestion}<span class="map-tip-unit">/100</span></dd></div>
        <div><dt>Avg speed</dt><dd>${district.avgSpeed}<span class="map-tip-unit">km/h</span></dd></div>
      </dl>
      <p class="map-tip-foot">Click to open city traffic view</p>
    </div>
  `;
}

/** Hover card for a published area aggregate inside the city density view. */
export function zoneTooltipHtml(zone: HeatZone, period: PeriodId): string {
  const sample = zone.series[period];
  return `
    <div class="map-tip-body">
      <div class="map-tip-head">
        <span class="map-tip-title">${zone.name ?? zone.code}</span>
        <span class="map-tip-meta">1 km² aggregate</span>
      </div>
      <dl class="map-tip-grid">
        <div><dt>Trips</dt><dd>${formatNumber(sample.trips)}</dd></div>
        <div><dt>Avg speed</dt><dd>${sample.avgSpeed}<span class="map-tip-unit">km/h</span></dd></div>
        <div><dt>Congestion</dt><dd>${scoreDot(sample.congestion)}${sample.congestion}<span class="map-tip-unit">/100</span></dd></div>
      </dl>
      <p class="map-tip-foot">Aggregated from at least 25 trips</p>
    </div>
  `;
}
