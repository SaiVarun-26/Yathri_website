export interface HeatStop {
  label: string;
  color: string;
}

/**
 * Circular hotspot ramp (red family only):
 * very light red -> light red -> red -> dark red -> deep crimson.
 * No blue, no rainbow, no yellow.
 */
export const HEAT_STOPS: HeatStop[] = [
  { label: "Very Low", color: "#FEE2E2" },
  { label: "Low", color: "#FCA5A5" },
  { label: "Medium", color: "#EF4444" },
  { label: "High", color: "#B91C1C" },
  { label: "Extreme", color: "#7F1D1D" },
];

/** Leaflet.heat gradient stops (0 – 1 density) using the red hotspot ramp. */
export const HEAT_GRADIENT: Record<number, string> = {
  0.0: "#FEE2E2",
  0.2: "#FCA5A5",
  0.45: "#EF4444",
  0.68: "#B91C1C",
  0.86: "#7F1D1D",
  1.0: "#5C0A0A",
};

/** CSS linear gradient for the legend bar. */
export const HEAT_LEGEND_GRADIENT = `linear-gradient(90deg, ${[
  [0, "#FEE2E2"],
  [0.25, "#FCA5A5"],
  [0.5, "#EF4444"],
  [0.75, "#B91C1C"],
  [1, "#7F1D1D"],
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
