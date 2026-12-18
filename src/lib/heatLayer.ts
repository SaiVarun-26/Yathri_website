import L from "leaflet";
import {
  hotspotOpacityAt,
  hotspotRadiusAt,
  hotspotRgbAt,
  type HotspotStyle,
} from "./heat";

/**
 * Individual circular hotspot layer for Leaflet.
 *
 * Every hotspot is ONE soft Gaussian circle on a single canvas: strong centre,
 * fading edges, transparent outside. There is no density field, no grid, and
 * no per-hotspot DOM node. When traffic changes, each circle eases to its new
 * radius, opacity, and colour in ~420 ms with easeInOutCubic.
 */

export interface HotspotDatum {
  id: string;
  lat: number;
  lng: number;
  /** 0 – 1 traffic amount. */
  intensity: number;
}

export interface HotspotLayerOptions extends L.LayerOptions {
  style?: HotspotStyle;
  transitionMs?: number;
  pane?: string;
}

type Rgb = [number, number, number];

interface SpotStyle {
  radius: number;
  alpha: number;
  color: Rgb;
}

interface AnimatedSpot {
  id: string;
  lat: number;
  lng: number;
  intensity: number;
  from: SpotStyle;
  to: SpotStyle;
  start: number;
  removing: boolean;
}

const FALLBACK_STYLE: HotspotStyle = {
  minRadius: 8,
  maxRadius: 34,
  minOpacity: 0.4,
  maxOpacity: 0.9,
  referenceZoom: 11.25,
};

const DEFAULT_TRANSITION_MS = 420;
const FADE_OUT_MS = 380;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

interface MapInternals {
  _getMapPanePos(): L.Point;
  _getCenterOffset(center: L.LatLng): L.Point;
}

export class HotspotCanvasLayer extends L.Layer {
  declare options: HotspotLayerOptions;

  private _leafletMap: L.Map | null = null;
  private _canvas: HTMLCanvasElement | null = null;
  private _ctx: CanvasRenderingContext2D | null = null;
  private _width = 0;
  private _height = 0;
  private _spots = new Map<string, AnimatedSpot>();
  private _frame: number | null = null;
  private _removeTimer: number | null = null;
  private _duration = DEFAULT_TRANSITION_MS;

  constructor(hotspots: HotspotDatum[] = [], options: HotspotLayerOptions = {}) {
    super();
    L.setOptions(this, { pane: "overlayPane", transitionMs: DEFAULT_TRANSITION_MS, ...options });
    this._duration = prefersReducedMotion()
      ? 0
      : (this.options.transitionMs ?? DEFAULT_TRANSITION_MS);
    this._seed(hotspots);
  }

  private get _style(): HotspotStyle {
    return this.options.style ?? FALLBACK_STYLE;
  }

  private _target(datum: HotspotDatum, zoom: number): SpotStyle {
    const style = this._style;
    return {
      radius: hotspotRadiusAt(datum.intensity, style, zoom),
      alpha: hotspotOpacityAt(datum.intensity, style),
      color: hotspotRgbAt(datum.intensity),
    };
  }

  private _seed(hotspots: HotspotDatum[]) {
    const zoom = this._leafletMap?.getZoom() ?? this._style.referenceZoom;
    const now = performance.now();
    for (const datum of hotspots) {
      const target = this._target(datum, zoom);
      this._spots.set(datum.id, {
        id: datum.id,
        lat: datum.lat,
        lng: datum.lng,
        intensity: datum.intensity,
        from: { radius: target.radius * 0.55, alpha: 0, color: target.color },
        to: target,
        start: now,
        removing: false,
      });
    }
  }

  /** Replaces the hotspot set; existing circles ease to their new targets. */
  setHotspots(hotspots: HotspotDatum[]): this {
    this._transition(hotspots);
    this._scheduleDraw();
    return this;
  }

  private _styleAt(spot: AnimatedSpot, now: number): SpotStyle {
    const p =
      this._duration <= 0 ? 1 : Math.min(1, Math.max(0, (now - spot.start) / this._duration));
    const e = easeInOutCubic(p);
    return {
      radius: lerp(spot.from.radius, spot.to.radius, e),
      alpha: lerp(spot.from.alpha, spot.to.alpha, e),
      color: [
        lerp(spot.from.color[0], spot.to.color[0], e),
        lerp(spot.from.color[1], spot.to.color[1], e),
        lerp(spot.from.color[2], spot.to.color[2], e),
      ],
    };
  }

  private _differs(a: SpotStyle, b: SpotStyle): boolean {
    return (
      Math.abs(a.radius - b.radius) > 0.05 ||
      Math.abs(a.alpha - b.alpha) > 0.004 ||
      Math.abs(a.color[0] - b.color[0]) +
        Math.abs(a.color[1] - b.color[1]) +
        Math.abs(a.color[2] - b.color[2]) >
        1.5
    );
  }

  private _transition(hotspots: HotspotDatum[]) {
    const now = performance.now();
    const zoom = this._leafletMap?.getZoom() ?? this._style.referenceZoom;
    const byId = new Map(hotspots.map((item) => [item.id, item]));

    for (const [id, spot] of this._spots) {
      const datum = byId.get(id);
      const current = this._styleAt(spot, now);

      if (datum && !spot.removing) {
        spot.lat = datum.lat;
        spot.lng = datum.lng;
        spot.intensity = datum.intensity;
        const target = this._target(datum, zoom);
        if (this._differs(current, target)) {
          spot.from = current;
          spot.to = target;
          spot.start = now;
        }
      } else if (datum && spot.removing) {
        // The hotspot came back before its fade-out ended.
        spot.lat = datum.lat;
        spot.lng = datum.lng;
        spot.intensity = datum.intensity;
        spot.removing = false;
        spot.from = current;
        spot.to = this._target(datum, zoom);
        spot.start = now;
      } else if (!spot.removing) {
        spot.removing = true;
        spot.from = current;
        spot.to = { radius: current.radius * 0.82, alpha: 0, color: current.color };
        spot.start = now;
      }
    }

    for (const datum of hotspots) {
      if (this._spots.has(datum.id)) continue;
      const target = this._target(datum, zoom);
      this._spots.set(datum.id, {
        id: datum.id,
        lat: datum.lat,
        lng: datum.lng,
        intensity: datum.intensity,
        from: { radius: target.radius * 0.55, alpha: 0, color: target.color },
        to: target,
        start: now,
        removing: false,
      });
    }
  }

  private _scheduleDraw() {
    if (!this._leafletMap || this._frame !== null) return;
    this._frame = L.Util.requestAnimFrame(this._tick, this);
  }

  private _tick() {
    this._frame = null;
    if (!this._leafletMap) return;

    const now = performance.now();
    const duration = this._duration;
    let animating = false;

    for (const [id, spot] of this._spots) {
      const p = duration <= 0 ? 1 : (now - spot.start) / duration;
      if (p < 1) animating = true;
      else if (spot.removing) this._spots.delete(id);
    }

    this._draw(now);
    if (animating) this._scheduleDraw();
  }

  private _draw(now: number) {
    const map = this._leafletMap;
    const ctx = this._ctx;
    if (!map || !ctx) return;

    ctx.clearRect(0, 0, this._width, this._height);

    const spots = [...this._spots.values()];
    // Draw weak circles first so strong hotspots sit on top.
    spots.sort((a, b) => a.to.alpha - b.to.alpha || a.to.radius - b.to.radius);

    for (const spot of spots) {
      const style = this._styleAt(spot, now);
      if (style.alpha <= 0.008 || style.radius <= 0.5) continue;

      const point = map.latLngToContainerPoint([spot.lat, spot.lng]);
      const r = style.radius;
      if (
        point.x + r < 0 ||
        point.y + r < 0 ||
        point.x - r > this._width ||
        point.y - r > this._height
      ) {
        continue;
      }

      const R = Math.round(style.color[0]);
      const G = Math.round(style.color[1]);
      const B = Math.round(style.color[2]);
      const a = style.alpha;
      const rgba = (alpha: number) => `rgba(${R},${G},${B},${alpha.toFixed(3)})`;

      // Gaussian-like falloff: strong centre, soft edge, fully transparent rim.
      const gradient = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, r);
      gradient.addColorStop(0, rgba(a));
      gradient.addColorStop(0.22, rgba(a * 0.84));
      gradient.addColorStop(0.46, rgba(a * 0.46));
      gradient.addColorStop(0.7, rgba(a * 0.17));
      gradient.addColorStop(0.87, rgba(a * 0.045));
      gradient.addColorStop(1, rgba(0));

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(point.x, point.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private _initCanvas() {
    const canvas = L.DomUtil.create(
      "canvas",
      "leaflet-hotspot-layer leaflet-layer gis-hotspot-layer",
    ) as HTMLCanvasElement;
    const originProp = L.DomUtil.testProp([
      "transformOrigin",
      "WebkitTransformOrigin",
      "msTransformOrigin",
    ]);
    if (originProp) canvas.style[originProp as "transformOrigin"] = "50% 50%";

    const size = this._leafletMap ? this._leafletMap.getSize() : L.point(0, 0);
    canvas.width = size.x;
    canvas.height = size.y;
    this._width = size.x;
    this._height = size.y;

    const animated = Boolean(
      this._leafletMap?.options.zoomAnimation && (L.Browser as { any3d?: boolean }).any3d,
    );
    L.DomUtil.addClass(canvas, `leaflet-zoom-${animated ? "animated" : "hide"}`);

    this._canvas = canvas;
    this._ctx = canvas.getContext("2d");
  }

  onAdd(map: L.Map): this {
    this._leafletMap = map;
    if (this._removeTimer !== null) {
      window.clearTimeout(this._removeTimer);
      this._removeTimer = null;
    }
    if (!this._canvas) this._initCanvas();

    const pane = map.getPane(this.options.pane ?? "overlayPane") ?? map.getPanes().overlayPane;
    const canvas = this._canvas;
    if (canvas) {
      pane.appendChild(canvas);
      // Smooth cross-fade in when a new scope mounts.
      canvas.style.transition = `opacity ${FADE_OUT_MS}ms ease`;
      canvas.style.opacity = "0";
      L.Util.requestAnimFrame(() => {
        if (canvas.parentNode) canvas.style.opacity = "1";
      });
    }

    map.on("moveend", this._reset, this);
    map.on("resize", this._reset, this);
    if (map.options.zoomAnimation && (L.Browser as { any3d?: boolean }).any3d) {
      map.on("zoomanim", this._animateZoom, this);
    }
    this._reset();
    return this;
  }

  onRemove(map: L.Map): this {
    const canvas = this._canvas;
    map.off("moveend", this._reset, this);
    map.off("resize", this._reset, this);
    map.off("zoomanim", this._animateZoom, this);
    if (this._frame !== null) {
      L.Util.cancelAnimFrame(this._frame);
      this._frame = null;
    }
    this._leafletMap = null;
    if (canvas && canvas.parentNode) {
      // Fade the old hotspots out before detaching the canvas.
      canvas.style.opacity = "0";
      this._removeTimer = window.setTimeout(() => {
        this._removeTimer = null;
        const parent = canvas.parentNode;
        if (parent) parent.removeChild(canvas);
      }, FADE_OUT_MS);
    }
    return this;
  }

  private _reset() {
    const map = this._leafletMap;
    const canvas = this._canvas;
    if (!map || !canvas) return;

    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);

    const size = map.getSize();
    if (this._width !== size.x) {
      canvas.width = size.x;
      this._width = size.x;
    }
    if (this._height !== size.y) {
      canvas.height = size.y;
      this._height = size.y;
    }

    // Snap every circle to the current zoom and map position.
    const zoom = map.getZoom();
    for (const [id, spot] of this._spots) {
      if (spot.removing) {
        this._spots.delete(id);
        continue;
      }
      const target = this._target(
        { id: spot.id, lat: spot.lat, lng: spot.lng, intensity: spot.intensity },
        zoom,
      );
      spot.from = target;
      spot.to = target;
      spot.start = 0;
    }

    if (this._frame !== null) {
      L.Util.cancelAnimFrame(this._frame);
      this._frame = null;
    }
    this._scheduleDraw();
  }

  private _animateZoom(e: L.ZoomAnimEvent) {
    if (!this._canvas || !this._leafletMap) return;
    const mapInternals = this._leafletMap as unknown as MapInternals;
    const scale = this._leafletMap.getZoomScale(e.zoom);
    const offset = mapInternals
      ._getCenterOffset(e.center)
      .multiplyBy(-scale)
      .subtract(mapInternals._getMapPanePos());
    if (L.DomUtil.setTransform) {
      L.DomUtil.setTransform(this._canvas, offset, scale);
    } else {
      this._canvas.style.transform = `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`;
    }
  }
}

export function hotspotLayer(
  hotspots: HotspotDatum[] = [],
  options: HotspotLayerOptions = {},
): HotspotCanvasLayer {
  return new HotspotCanvasLayer(hotspots, options);
}
