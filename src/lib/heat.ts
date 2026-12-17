export interface HeatStop {
  label: string;
  color: string;
}

/**
 * Density ramp for the GIS heatmap:
 * low -> light yellow, then orange, red, dark red, almost black.
 */
export const HEAT_STOPS: HeatStop[] = [
  { label: "Very Low", color: "#FEF3A0" },
  { label: "Low", color: "#FACC15" },
  { label: "Medium", color: "#FB923C" },
  { label: "High", color: "#DC2626" },
  { label: "Extreme", color: "#7F1D1D" },
];

/** One fill colour for a whole locality polygon from its density (0 – 1). */
export function heatFillColor(density: number): string {
  if (density >= 0.8) return HEAT_STOPS[4].color;
  if (density >= 0.6) return HEAT_STOPS[3].color;
  if (density >= 0.4) return HEAT_STOPS[2].color;
  if (density >= 0.2) return HEAT_STOPS[1].color;
  return HEAT_STOPS[0].color;
}

/** Leaflet.heat gradient stops (0 – 1 density). */
export const HEAT_GRADIENT: Record<number, string> = {
  0.0: "#FFFDE7",
  0.15: "#FFF176",
  0.3: "#FFB300",
  0.45: "#F4511E",
  0.56: "#C62828",
  0.66: "#7F0000",
  0.76: "#2A0000",
  0.86: "#140000",
  1.0: "#0A0000",
};

/** CSS linear gradient for the legend bar. */
export const HEAT_LEGEND_GRADIENT = `linear-gradient(90deg, ${[
  [0, "#FFFDE7"],
  [0.15, "#FFF176"],
  [0.3, "#FFB300"],
  [0.45, "#F4511E"],
  [0.56, "#C62828"],
  [0.66, "#7F0000"],
  [0.86, "#140000"],
  [1, "#0A0000"],
]
  .map(([at, color]) => `${color} ${Number(at) * 100}%`)
  .join(", ")})`;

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
