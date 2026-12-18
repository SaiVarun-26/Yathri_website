import type L from "leaflet";

export interface HeatStop {
  label: string;
  color: string;
}

/**
 * Hotspot ramp (red family only):
 * very light red -> light red -> red -> dark red -> deep crimson.
 * No blue, no rainbow, no yellow.
 */
export const HEAT_STOPS: HeatStop[] = [
  { label: "Very Low", color: "#FCA5A5" },
  { label: "Low", color: "#F87171" },
  { label: "Medium", color: "#EF4444" },
  { label: "High", color: "#B91C1C" },
  { label: "Extreme", color: "#6B0A16" },
];

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const value = parseInt(hex.replace("#", ""), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const STOP_RGB: Rgb[] = HEAT_STOPS.map((stop) => hexToRgb(stop.color));

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Blended red-ramp colour for a 0 – 1 traffic intensity. */
export function hotspotRgbAt(intensity: number): Rgb {
  const t = clamp01(intensity);
  const scaled = t * (STOP_RGB.length - 1);
  const index = Math.min(STOP_RGB.length - 2, Math.floor(scaled));
  const local = scaled - index;
  const from = STOP_RGB[index]!;
  const to = STOP_RGB[index + 1]!;
  return [
    from[0] + (to[0] - from[0]) * local,
    from[1] + (to[1] - from[1]) * local,
    from[2] + (to[2] - from[2]) * local,
  ];
}

/** CSS colour for the hover card dot. */
export function hotspotCssColor(intensity: number): string {
  const [r, g, b] = hotspotRgbAt(intensity);
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

/** Human label for one hotspot intensity. */
export function hotspotLevel(intensity: number): string {
  if (intensity < 0.2) return "Very Low";
  if (intensity < 0.42) return "Low";
  if (intensity < 0.64) return "Medium";
  if (intensity < 0.84) return "High";
  return "Extreme";
}

export interface HotspotStyle {
  /** Circle radius (px) at the reference zoom for almost no traffic. */
  minRadius: number;
  /** Circle radius (px) at the reference zoom for extreme traffic. */
  maxRadius: number;
  /** Centre opacity for almost no traffic. */
  minOpacity: number;
  /** Centre opacity for extreme traffic. */
  maxOpacity: number;
  /** Zoom at which minRadius / maxRadius apply directly. */
  referenceZoom: number;
}

/** Size and opacity ranges per view. Colours always come from the red ramp. */
export const HOTSPOT_STYLES: Record<"locality" | "state" | "district", HotspotStyle> = {
  locality: {
    minRadius: 8,
    maxRadius: 34,
    minOpacity: 0.4,
    maxOpacity: 0.9,
    referenceZoom: 11.25,
  },
  state: {
    minRadius: 9,
    maxRadius: 32,
    minOpacity: 0.42,
    maxOpacity: 0.9,
    referenceZoom: 7.5,
  },
  district: {
    minRadius: 10,
    maxRadius: 38,
    minOpacity: 0.42,
    maxOpacity: 0.9,
    referenceZoom: 10,
  },
};

/** Mild size growth when zooming in, so circles stay readable. */
export function hotspotZoomScale(style: HotspotStyle, zoom: number): number {
  return Math.min(1.65, Math.max(0.8, Math.pow(2, (zoom - style.referenceZoom) * 0.35)));
}

/** Circle radius in pixels: traffic amount drives the size. */
export function hotspotRadiusAt(intensity: number, style: HotspotStyle, zoom: number): number {
  const t = clamp01(intensity);
  const base = style.minRadius + (style.maxRadius - style.minRadius) * Math.pow(t, 0.85);
  return base * hotspotZoomScale(style, zoom);
}

/** Centre opacity: traffic amount drives the opacity. */
export function hotspotOpacityAt(intensity: number, style: HotspotStyle): number {
  const t = clamp01(intensity);
  return style.minOpacity + (style.maxOpacity - style.minOpacity) * t;
}

export interface HotspotTarget {
  id: string;
  lat: number;
  lng: number;
  intensity: number;
}

interface HitMap {
  latLngToContainerPoint(latlng: [number, number]): L.Point;
  getZoom(): number;
}

/**
 * Finds the hotspot under a container point.
 * When circles overlap, the strongest (top-drawn) hotspot wins.
 */
export function findHotspotAt<T extends HotspotTarget>(
  map: HitMap,
  hotspots: readonly T[],
  point: L.Point,
  style: HotspotStyle,
): T | null {
  const zoom = map.getZoom();
  let best: T | null = null;
  let bestIntensity = -1;
  let bestDist = Infinity;

  for (const hotspot of hotspots) {
    const radius = hotspotRadiusAt(hotspot.intensity, style, zoom) + 3;
    if (radius < 6) continue;
    const centre = map.latLngToContainerPoint([hotspot.lat, hotspot.lng]);
    const dx = centre.x - point.x;
    const dy = centre.y - point.y;
    const dist = dx * dx + dy * dy;
    if (dist > radius * radius) continue;
    if (hotspot.intensity > bestIntensity || (hotspot.intensity === bestIntensity && dist < bestDist)) {
      best = hotspot;
      bestIntensity = hotspot.intensity;
      bestDist = dist;
    }
  }

  return best;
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
