import type { HeatZone } from "@/data/types";
import { PERIODS, type PeriodId } from "@/data/periods";

export interface HeatStop {
  label: string;
  color: string;
  opacity: number;
  /** Legend swatch diameter in px. */
  size: number;
}

/** Five density bands, pink through dark red as specified for the density map. */
export const HEAT_STOPS: HeatStop[] = [
  { label: "Very low", color: "#F6C6CE", opacity: 0.2, size: 7 },
  { label: "Low", color: "#F19AA6", opacity: 0.35, size: 9 },
  { label: "Medium", color: "#F08A45", opacity: 0.55, size: 11 },
  { label: "High", color: "#DE3B3B", opacity: 0.75, size: 14 },
  { label: "Very high", color: "#8E1B1B", opacity: 0.95, size: 17 },
];

const RAMP: { at: number; rgb: [number, number, number] }[] = [
  { at: 0, rgb: [246, 198, 206] },
  { at: 0.2, rgb: [241, 154, 166] },
  { at: 0.45, rgb: [240, 138, 69] },
  { at: 0.72, rgb: [222, 59, 59] },
  { at: 1, rgb: [142, 27, 27] },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Continuous ramp so band changes during playback do not pop. */
export function heatColor(density: number): string {
  const d = Math.min(1, Math.max(0, density));
  for (let i = 1; i < RAMP.length; i += 1) {
    if (d <= RAMP[i].at) {
      const prev = RAMP[i - 1];
      const next = RAMP[i];
      const t = (d - prev.at) / (next.at - prev.at || 1);
      const rgb = prev.rgb.map((channel, index) => Math.round(lerp(channel, next.rgb[index], t)));
      return `rgb(${rgb.join(", ")})`;
    }
  }
  return `rgb(${RAMP[RAMP.length - 1].rgb.join(", ")})`;
}

export interface HeatStyle {
  color: string;
  opacity: number;
  radius: number;
  band: number;
}

export function heatStyle(density: number): HeatStyle {
  const d = Math.min(1, Math.max(0, density));
  const band = d < 0.2 ? 0 : d < 0.38 ? 1 : d < 0.58 ? 2 : d < 0.8 ? 3 : 4;
  return {
    color: heatColor(d),
    opacity: 0.18 + d * 0.78,
    radius: 8 + d * 18,
    band,
  };
}

/** Congestion score colour used in lists and bars. */
export function congestionColor(score: number): string {
  if (score < 40) return "#16A34A";
  if (score < 55) return "#EAB308";
  if (score < 72) return "#F97316";
  return "#DC2626";
}

export function congestionLabel(score: number): string {
  if (score < 40) return "Free flow";
  if (score < 55) return "Moderate";
  if (score < 72) return "Heavy";
  return "Severe";
}

export interface InterpolatedZone {
  id: string;
  name: string | null;
  code: string;
  lat: number;
  lng: number;
  density: number;
  trips: number;
  congestion: number;
  avgSpeed: number;
}

/**
 * Samples a zone at an arbitrary timeline position (0 – 4), blending the
 * current window into the next so circles fade, drift and resize smoothly.
 */
export function sampleZone(zone: HeatZone, timeline: number): InterpolatedZone {
  const normalised = ((timeline % 4) + 4) % 4;
  const index = Math.floor(normalised);
  const fraction = normalised - index;
  const from: PeriodId = PERIODS[index].id;
  const to: PeriodId = PERIODS[(index + 1) % 4].id;
  const a = zone.series[from];
  const b = zone.series[to];

  return {
    id: zone.id,
    name: zone.name,
    code: zone.code,
    lat: lerp(a.lat, b.lat, fraction),
    lng: lerp(a.lng, b.lng, fraction),
    density: lerp(a.density, b.density, fraction),
    trips: lerp(a.trips, b.trips, fraction),
    congestion: lerp(a.congestion, b.congestion, fraction),
    avgSpeed: lerp(a.avgSpeed, b.avgSpeed, fraction),
  };
}
