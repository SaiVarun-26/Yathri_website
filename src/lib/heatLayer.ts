import L from "leaflet";

/**
 * Point-density heat layer for Leaflet.
 *
 * Adapted from Leaflet.heat / simpleheat (MIT, (c) 2014 Vladimir Agafonkin).
 * Every GPS point adds intensity; nearby points merge into one smooth density
 * field on a single canvas. No markers, no circles, no per-point React nodes.
 *
 * Added option `clip`: a list of polygons ([lat, lng] rings). After colouring,
 * the canvas is masked to these polygons, so heat never spills outside the
 * administrative boundary it belongs to.
 */

export type HeatLatLng = [number, number] | [number, number, number];

export interface HeatLayerOptions extends L.LayerOptions {
  radius?: number;
  blur?: number;
  max?: number;
  maxZoom?: number;
  minOpacity?: number;
  gradient?: Record<number, string>;
  /** Polygons as arrays of rings ([lat, lng]); outer ring first, then holes. */
  clip?: number[][][][] | null;
}

interface MapInternals {
  _animating?: boolean;
  _getMapPanePos(): L.Point;
  _getCenterOffset(center: L.LatLng): L.Point;
  getMaxZoom(): number;
}

const DEFAULTS = {
  radius: 25,
  blur: 15,
  max: 1,
  maxZoom: 18,
  minOpacity: 0.05,
  gradient: {
    0.2: "#FFF59D",
    0.4: "#FFC107",
    0.6: "#FB8C00",
    0.78: "#D32F2F",
    0.9: "#7F0000",
    1: "#140000",
  },
  pane: "overlayPane",
};

export class HeatLayer extends L.Layer {
  declare options: HeatLayerOptions;

  private _latlngs: HeatLatLng[];
  private _clip: number[][][][];
  private _canvas: HTMLCanvasElement | null = null;
  private _ctx: CanvasRenderingContext2D | null = null;
  private _circle: HTMLCanvasElement | null = null;
  private _grad: Uint8ClampedArray | null = null;
  private _r = 0;
  private _width = 0;
  private _height = 0;
  private _frame: number | null = null;
  private _removeTimer: number | null = null;
  private _heatMap: L.Map | null = null;

  constructor(points: HeatLatLng[] = [], options: HeatLayerOptions = {}) {
    super();
    L.setOptions(this, { ...DEFAULTS, ...options });
    this._latlngs = points;
    this._clip = options.clip ?? [];
    this._ensureOptions();
  }

  private _ensureOptions() {
    const opts = this.options;
    const radius = opts.radius ?? DEFAULTS.radius;
    const blur = opts.blur ?? DEFAULTS.blur;
    this._radius(radius, blur);
    this._gradient(opts.gradient ?? DEFAULTS.gradient);
    this._max = opts.max ?? DEFAULTS.max;
  }

  private _max = 1;

  setLatLngs(points: HeatLatLng[]): this {
    this._latlngs = points;
    this.redraw();
    return this;
  }

  setClip(polygons: number[][][][] | null): this {
    this._clip = polygons ?? [];
    this.redraw();
    return this;
  }

  redraw(): this {
    if (!this._heatMap || this._frame !== null) return this;
    if ((this._heatMap as unknown as MapInternals)._animating) return this;
    this._frame = L.Util.requestAnimFrame(this._redraw, this);
    return this;
  }

  onAdd(map: L.Map): this {
    this._heatMap = map;
    if (this._removeTimer !== null) {
      window.clearTimeout(this._removeTimer);
      this._removeTimer = null;
    }
    if (!this._canvas) this._initCanvas();
    const pane = map.getPane(this.options.pane ?? "overlayPane") ?? map.getPanes().overlayPane;
    if (this._canvas) {
      const canvas = this._canvas;
      pane.appendChild(canvas);
      // Smooth cross-fade in when a new scope mounts.
      canvas.style.transition = "opacity 380ms ease";
      canvas.style.opacity = "0";
      L.Util.requestAnimFrame(() => {
        if (canvas.parentNode) canvas.style.opacity = "1";
      });
    }
    map.on("moveend", this._reset, this);
    if (map.options.zoomAnimation && this._any3d()) {
      map.on("zoomanim", this._animateZoom, this);
    }
    this._reset();
    return this;
  }

  onRemove(map: L.Map): this {
    const canvas = this._canvas;
    map.off("moveend", this._reset, this);
    map.off("zoomanim", this._animateZoom, this);
    if (this._frame !== null) {
      L.Util.cancelAnimFrame(this._frame);
      this._frame = null;
    }
    this._heatMap = null;
    if (canvas && canvas.parentNode) {
      // Fade the old heatmap out before detaching its canvas.
      canvas.style.opacity = "0";
      this._removeTimer = window.setTimeout(() => {
        this._removeTimer = null;
        const parent = canvas.parentNode;
        if (parent) parent.removeChild(canvas);
      }, 380);
    }
    return this;
  }

  private _any3d(): boolean {
    return Boolean((L.Browser as { any3d?: boolean }).any3d);
  }

  private _initCanvas() {
    const canvas = L.DomUtil.create(
      "canvas",
      "leaflet-heatmap-layer leaflet-layer gis-heat-layer",
    ) as HTMLCanvasElement;
    const originProp = L.DomUtil.testProp([
      "transformOrigin",
      "WebkitTransformOrigin",
      "msTransformOrigin",
    ]);
    if (originProp) canvas.style[originProp as "transformOrigin"] = "50% 50%";

    const size = this._heatMap ? this._heatMap.getSize() : L.point(0, 0);
    canvas.width = size.x;
    canvas.height = size.y;
    this._width = size.x;
    this._height = size.y;

    const animated = Boolean(this._heatMap?.options.zoomAnimation && this._any3d());
    L.DomUtil.addClass(canvas, `leaflet-zoom-${animated ? "animated" : "hide"}`);

    this._canvas = canvas;
    this._ctx = canvas.getContext("2d", { willReadFrequently: true });
    this._ensureOptions();
  }

  /** Builds the soft circular brush (simpleheat radius). */
  private _radius(radius: number, blur: number) {
    const circle = document.createElement("canvas");
    const ctx = circle.getContext("2d");
    if (!ctx) return;
    this._r = radius + blur;
    circle.width = circle.height = this._r * 2;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 200;
    ctx.shadowBlur = blur;
    ctx.shadowColor = "black";
    ctx.beginPath();
    ctx.arc(this._r - 200, this._r - 200, radius, 0, Math.PI * 2, true);
    ctx.closePath();
    ctx.fill();
    this._circle = circle;
  }

  /** Builds the colour lookup from the gradient stops. */
  private _gradient(gradient: Record<number, string>) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = 1;
    canvas.height = 256;
    const linear = ctx.createLinearGradient(0, 0, 0, 256);
    for (const key of Object.keys(gradient)) {
      linear.addColorStop(Number(key), gradient[Number(key)]);
    }
    ctx.fillStyle = linear;
    ctx.fillRect(0, 0, 1, 256);
    this._grad = ctx.getImageData(0, 0, 1, 256).data;
  }

  private _reset() {
    if (!this._heatMap || !this._canvas) return;
    const topLeft = this._heatMap.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(this._canvas, topLeft);

    const size = this._heatMap.getSize();
    if (this._width !== size.x) {
      this._canvas.width = size.x;
      this._width = size.x;
    }
    if (this._height !== size.y) {
      this._canvas.height = size.y;
      this._height = size.y;
    }
    this._redraw();
  }

  private _redraw() {
    this._frame = null;
    const map = this._heatMap;
    const ctx = this._ctx;
    if (!map || !ctx) return;

    const mapInternals = map as unknown as MapInternals;
    const radius = this._r;
    const size = map.getSize();
    const padding = radius;
    const bounds = new L.Bounds(L.point([-padding, -padding]), size.add([padding, padding]));
    const max = this.options.max ?? this._max;
    const maxZoom = this.options.maxZoom ?? map.getMaxZoom();
    const zoomFactor = 1 / Math.pow(2, Math.max(0, Math.min(maxZoom - map.getZoom(), 12)));
    const cell = radius / 2;

    const panePos = mapInternals._getMapPanePos();
    const offsetX = panePos.x % cell;
    const offsetY = panePos.y % cell;

    // Merge points that fall in the same small cell (Leaflet.heat algorithm).
    const grid: ([number, number, number] | undefined)[][] = [];
    const latlngs = this._latlngs;

    for (let i = 0; i < latlngs.length; i += 1) {
      const item = latlngs[i];
      const point = map.latLngToContainerPoint([item[0], item[1]]);
      if (!bounds.contains(point)) continue;

      const x = Math.floor((point.x - offsetX) / cell) + 2;
      const y = Math.floor((point.y - offsetY) / cell) + 2;
      const weight = item.length > 2 ? Number(item[2]) : 1;
      const scaled = weight * zoomFactor;

      const row = grid[y] ?? (grid[y] = []);
      const slot = row[x];
      if (slot) {
        slot[0] = (slot[0] * slot[2] + point.x * scaled) / (slot[2] + scaled);
        slot[1] = (slot[1] * slot[2] + point.y * scaled) / (slot[2] + scaled);
        slot[2] += scaled;
      } else {
        row[x] = [point.x, point.y, scaled];
      }
    }

    const data: [number, number, number][] = [];
    for (const row of grid) {
      if (!row) continue;
      for (const slot of row) {
        if (slot) data.push([Math.round(slot[0]), Math.round(slot[1]), Math.min(slot[2], max)]);
      }
    }
    this._draw(data);
  }

  /** Draws the density field and masks it to the clip polygons. */
  private _draw(data: [number, number, number][]) {
    const ctx = this._ctx;
    const canvas = this._canvas;
    if (!ctx || !canvas || !this._circle || !this._grad) return;

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, this._width, this._height);

    const minOpacity = this.options.minOpacity ?? DEFAULTS.minOpacity;
    const max = this.options.max ?? this._max;
    for (const [x, y, weight] of data) {
      ctx.globalAlpha = Math.max(weight / (max || 1), minOpacity);
      ctx.drawImage(this._circle, x - this._r, y - this._r);
    }

    const image = ctx.getImageData(0, 0, this._width, this._height);
    const pixels = image.data;
    const grad = this._grad;
    for (let i = 3, len = pixels.length; i < len; i += 4) {
      const alpha = 4 * pixels[i];
      if (alpha) {
        pixels[i - 3] = grad[alpha];
        pixels[i - 2] = grad[alpha + 1];
        pixels[i - 1] = grad[alpha + 2];
      }
    }
    ctx.putImageData(image, 0, 0);

    // Clip the heat canvas to the administrative boundary.
    if (this._clip.length && this._heatMap) {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "destination-in";
      ctx.beginPath();
      for (const polygon of this._clip) {
        for (const ring of polygon) {
          for (let i = 0; i < ring.length; i += 1) {
            const point = this._heatMap.latLngToContainerPoint([ring[i][0], ring[i][1]]);
            if (i === 0) ctx.moveTo(point.x, point.y);
            else ctx.lineTo(point.x, point.y);
          }
          ctx.closePath();
        }
      }
      ctx.fill("evenodd");
      ctx.globalCompositeOperation = "source-over";
    }
  }

  private _animateZoom(e: L.ZoomAnimEvent) {
    if (!this._canvas || !this._heatMap) return;
    const mapInternals = this._heatMap as unknown as MapInternals;
    const scale = this._heatMap.getZoomScale(e.zoom);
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

export function heatLayer(points: HeatLatLng[] = [], options: HeatLayerOptions = {}): HeatLayer {
  return new HeatLayer(points, options);
}
