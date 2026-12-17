import type { PeriodId } from "@/data/periods";
import type { District, PeriodMetrics, WardDensity } from "@/data/types";
import type { GccZoneInfo } from "@/data/chennai-gcc";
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

/** Hover card for a GCC ward: zone name, ward, trips, congestion, average speed. */
export function wardTooltipHtml(ward: WardDensity, period: PeriodId): string {
  const sample = ward.series[period];
  return `
    <div class="map-tip-body">
      <div class="map-tip-head">
        <span class="map-tip-title">Zone ${ward.zoneId} · ${ward.zoneName}</span>
        <span class="map-tip-meta">Ward ${ward.ward}</span>
      </div>
      <dl class="map-tip-grid">
        <div><dt>Ward</dt><dd>${ward.ward}</dd></div>
        <div><dt>Congestion</dt><dd>${scoreDot(sample.congestion)}${sample.congestion}<span class="map-tip-unit">/100</span></dd></div>
        <div><dt>Avg speed</dt><dd>${sample.avgSpeed}<span class="map-tip-unit">km/h</span></dd></div>
        <div><dt>Trips</dt><dd>${formatNumber(sample.trips)}</dd></div>
      </dl>
      <p class="map-tip-foot">Click to zoom to this ward</p>
    </div>
  `;
}

/** Hover card for a GCC zone: name, wards, localities and current window metrics. */
export function zoneTooltipHtml(
  zone: GccZoneInfo,
  sample: PeriodMetrics,
  wards: number,
): string {
  return `
    <div class="map-tip-body">
      <div class="map-tip-head">
        <span class="map-tip-title">Zone ${zone.zoneId} · ${zone.name}</span>
        <span class="map-tip-meta">${wards} wards</span>
      </div>
      <dl class="map-tip-grid">
        <div><dt>Trips</dt><dd>${formatNumber(sample.trips)}</dd></div>
        <div><dt>Congestion</dt><dd>${scoreDot(sample.congestion)}${sample.congestion}<span class="map-tip-unit">/100</span></dd></div>
        <div><dt>Avg speed</dt><dd>${sample.avgSpeed}<span class="map-tip-unit">km/h</span></dd></div>
      </dl>
      <p class="map-tip-foot">Localities: ${zone.localities.join(", ")}</p>
    </div>
  `;
}
