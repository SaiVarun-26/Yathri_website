export interface HeatStop {
  label: string;
  color: string;
}

/**
 * Density ramp for the GIS heatmap:
 * low -> light yellow, then orange, red, dark red, almost black.
 */
export const HEAT_STOPS: HeatStop[] = [
  { label: "Very low", color: "#FFF59D" },
  { label: "Low", color: "#FFC107" },
  { label: "Medium", color: "#FB8C00" },
  { label: "High", color: "#D32F2F" },
  { label: "Very high", color: "#140000" },
];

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
