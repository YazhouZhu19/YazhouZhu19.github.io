import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  Globe2,
  Map as MapIcon,
  Minus,
  Plus,
  Scan,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Moon,
  Blend,
} from "lucide-react";
import {
  clamp,
  curvePoint,
  drawGeography,
  drawResearch,
  fitCanvas,
  frame,
  home,
  wrap,
  targetCamera,
  type Camera,
  type Scene,
  type Pin,
  type Frame,
} from "./cartography";
import { format, names } from "./model";

type Props = {
  scene: Scene;
  select: (city: number) => void;
  setFlat: (flat: boolean) => void;
  setDensity: (active: boolean) => void;
  resetKey: number;
};
type Move = { x: number; y: number };
const distance = (a: Move, b: Move) => Math.hypot(a.x - b.x, a.y - b.y);
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function MapView({ scene, select, setFlat, setDensity, resetKey }: Props) {
  const geo = useRef<HTMLCanvasElement>(null),
    research = useRef<HTMLCanvasElement>(null),
    particles = useRef<HTMLCanvasElement>(null);
  const settle = useRef(0);
  const coords = useRef<HTMLSpanElement>(null);
  const inverse = useRef<ReturnType<typeof drawGeography> | null>(null);
  const [initial] = useState(() => targetCamera(scene));
  const camera = useRef<Camera>(initial);
  const latest = useRef(scene);
  const geometry = useRef<Frame | null>(null);
  const targets = useRef<Pin[]>([]);
  const raf = useRef(0),
    fly = useRef(0);
  const pointers = useRef(new Map<number, Move>());
  const origin = useRef<Move | null>(null);
  const [tooltip, setTooltip] = useState<Pin | null>(null);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState(false);
  const drawing = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = geo.current!,
      plot = research.current!,
      overlay = particles.current!;
    let last = "",
      projection: ReturnType<typeof drawGeography>,
      tick = 0;
    function render() {
      raf.current = 0;
      const sc = latest.current,
        cam = camera.current;
      const f = frame(
        canvas.clientWidth,
        canvas.clientHeight,
        cam.zoom,
        sc.flat,
        sc.drawer,
        sc.partner !== null,
      );
      const moving = !!(pointers.current.size || fly.current || settle.current);
      if (moving) f.dpr = Math.min(f.dpr, 1);
      // Limit the rotating background’s pixel count on large screens. Keep
      // markers and labels in CSS pixels and restore native detail at rest.
      const base =
        moving && !sc.flat
          ? { ...f, dpr: Math.min(f.dpr, Math.max(0.7, Math.sqrt(760000 / (f.w * f.h)))) }
          : f;
      geometry.current = f;
      if (!f.w || !f.h) return;
      const key = [f.w, f.h, cam.lon, cam.lat, cam.zoom, sc.flat, moving, f.dpr, f.cx, f.cy, f.scale].join(
        "|",
      );
      if (last !== key) {
        projection = drawGeography(fitCanvas(canvas, base), sc.world, sc.flat, cam, f, moving);
        inverse.current = projection;
        last = key;
      }
      const { pins, paths } = drawResearch(fitCanvas(plot, f), sc, cam, f, projection, moving);
      targets.current = pins;
      setZoom(cam.zoom);
      cancelAnimationFrame(tick);
      if (moving || motion.matches || !paths.length || document.hidden) {
        overlay.hidden = true;
        return;
      }
      overlay.hidden = false;
      const ctx = fitCanvas(overlay, { ...f, dpr: Math.min(1.5, f.dpr) });

      let prev = -Infinity;
      const animate = (ms: number) => {
        tick = requestAnimationFrame(animate);
        if (ms - prev < 1000 / 30 - 1) return;
        prev = ms;
        ctx.clearRect(0, 0, f.w, f.h);
        ctx.fillStyle = "#7edaec";
        for (let i = 0; i < Math.min(paths.length, 40); i++) {
          const t = (ms / (3200 + (i % 5) * 420) + 0.273 * i) % 1;
          const [x, y] = curvePoint(paths[i], t);
          ctx.globalAlpha = Math.sin(t * Math.PI) * 0.86;
          ctx.beginPath();
          ctx.arc(x, y, 1.18, 0, 2 * Math.PI);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      };
      tick = requestAnimationFrame(animate);
    }
    drawing.current = () => {
      if (!raf.current) raf.current = requestAnimationFrame(render);
    };
    const resize = new ResizeObserver(() => {
      setTooltip(null);
      drawing.current();
    });
    resize.observe(canvas);
    function wheel(e: WheelEvent) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      scaleBy(
        Math.exp(clamp(-e.deltaY * (e.deltaMode === 1 ? 0.036 : 0.0018), -0.44, 0.44)),
        e.clientX - rect.left,
        e.clientY - rect.top,
      );
    }
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const redraw = () => drawing.current();
    document.addEventListener("visibilitychange", redraw);
    motion.addEventListener("change", redraw);
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      resize.disconnect();
      document.removeEventListener("visibilitychange", redraw);
      motion.removeEventListener("change", redraw);
      clearTimeout(settle.current);
      canvas.removeEventListener("wheel", wheel);
      [raf.current, fly.current, tick].forEach(cancelAnimationFrame);
    };
  }, []);

  useEffect(() => {
    const prev = latest.current;
    latest.current = scene;
    setTooltip(null);
    if (prev.flat !== scene.flat || prev.focus !== scene.focus || prev.partner !== scene.partner)
      moveTo(targetCamera(scene), prev.flat !== scene.flat);
    drawing.current();
  }, [scene]);
  useEffect(() => {
    if (resetKey > 0) moveTo(home(latest.current.flat));
  }, [resetKey]);

  function stop() {
    clearTimeout(settle.current);
    settle.current = 0;
    cancelAnimationFrame(fly.current);
    fly.current = 0;
    setTooltip(null);
  }
  function moveTo(end: Camera, immediate = false) {
    stop();
    const start = { ...camera.current },
      t0 = performance.now();
    const step = (now: number) => {
      const p = clamp((now - t0) / 620, 0, 1),
        t = p * p * (3 - 2 * p);
      camera.current = {
        lon: wrap(start.lon + wrap(end.lon - start.lon) * t),
        lat: start.lat + (end.lat - start.lat) * t,
        zoom: start.zoom + (end.zoom - start.zoom) * t,
      };
      fly.current = p === 1 ? 0 : requestAnimationFrame(step);
      drawing.current();
    };
    if (immediate || still()) step(t0 + 650);
    else fly.current = requestAnimationFrame(step);
  }
  function pan(x: number, y: number) {
    const f = geometry.current;
    if (!f) return;
    const c = camera.current;
    c.lon = wrap(c.lon - ((x / f.scale) * 180) / Math.PI);
    c.lat = clamp(c.lat + ((y / f.scale) * 180) / Math.PI, -86, 86);
  }
  function beginNavigation() {
    stop();
    if (!pointers.current.size) {
      settle.current = window.setTimeout(() => {
        settle.current = 0;
        drawing.current();
      }, 135);
    }
  }
  function scaleBy(factor: number, x?: number, y?: number) {
    beginNavigation();
    const c = camera.current,
      old = c.zoom;
    c.zoom = clamp(old * factor, latest.current.flat ? 1 : 0.57, 32);
    const f = geometry.current;
    if (f && x !== undefined && y !== undefined) {
      const delta = old / c.zoom - 1;
      pan((x - f.cx) * delta, (y - f.cy) * delta);
    }
    drawing.current();
  }
  function hit(point: Move) {
    const r = geo.current!.getBoundingClientRect();
    let near: Pin | null = null,
      best = Infinity;
    for (const pin of targets.current) {
      const dx = point.x - r.left - pin.x,
        dy = point.y - r.top - pin.y;
      const radius = Math.max(8, pin.r + 3);
      if (Math.abs(dx) > radius || Math.abs(dy) > radius) continue;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= radius && d - pin.r * 0.7 < best) {
        near = pin;
        best = d - pin.r * 0.7;
      }
    }
    return near;
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0) return;
    stop();
    const p = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, p);
    origin.current = pointers.current.size === 1 ? p : null;
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const id = e.pointerId,
      p = { x: e.clientX, y: e.clientY };
    const prev = pointers.current.get(id);
    if (!prev) {
      if (e.pointerType !== "touch") {
        setTooltip(hit(p));
        const f = geometry.current;
        if (coords.current && f) {
          const rect = e.currentTarget.getBoundingClientRect(),
            x = p.x - rect.left,
            y = p.y - rect.top;
          const point =
            scene.flat || Math.hypot(x - f.cx, y - f.cy) <= f.scale
              ? inverse.current?.invert?.([x, y])
              : null;
          coords.current.textContent =
            point && point.every(Number.isFinite) && Math.abs(point[1]) <= 90
              ? point[1].toFixed(3) + "°, " + point[0].toFixed(3) + "°"
              : "—";
        }
      }
      return;
    }
    if (origin.current && distance(p, origin.current) < 4) return;
    origin.current = null;
    const other = [...pointers.current.entries()].find(([n]) => n !== id)?.[1];
    if (other) scaleBy(distance(p, other) / Math.max(1, distance(prev, other)));
    else pan(p.x - prev.x, p.y - prev.y);
    pointers.current.set(id, p);
    setDrag(true);
    drawing.current();
  }
  function release(e: PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    if (origin.current && e.type === "pointerup") {
      const pin = hit(origin.current);
      if (pin) select(pin.hub.city);
    }
    origin.current = null;
    if (!pointers.current.size) setDrag(false);
    drawing.current();
  }
  function key(e: KeyboardEvent) {
    const moves: Record<string, number[]> = {
      ArrowUp: [0, 45],
      ArrowDown: [0, -45],
      ArrowLeft: [45, 0],
      ArrowRight: [-45, 0],
    };
    if (Object.hasOwn(moves, e.key)) {
      beginNavigation();
      const [x, y] = moves[e.key];
      pan(x, y);
      drawing.current();
    } else if (e.key === "+" || e.key === "=") scaleBy(1.45);
    else if (e.key === "-") scaleBy(1 / 1.45);
    else if (e.key.toLowerCase() === "r") moveTo(home(scene.flat));
    else return;
    e.preventDefault();
  }
  const f = geometry.current;
  return (
    <>
      <canvas
        ref={geo}
        className={
          "geography " + (zoom > 1.1 ? "zoomed " : "") + (drag ? "dragging" : tooltip ? "pointing" : "")
        }
        tabIndex={0}
        aria-label="World research map. Drag or use arrow keys to move, plus and minus to zoom, R to reset. Cities are also in the explorer."
        onKeyDown={key}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onPointerLeave={() => {
          setTooltip(null);
          if (coords.current) coords.current.textContent = "—";
        }}
        onDoubleClick={(e) => {
          if (!hit({ x: e.clientX, y: e.clientY })) {
            const r = e.currentTarget.getBoundingClientRect();
            scaleBy(1.7, e.clientX - r.left, e.clientY - r.top);
          }
        }}
      />
      <canvas aria-hidden ref={research} className="overlay" />
      <canvas aria-hidden ref={particles} className="overlay" />
      {tooltip && f && (
        <div
          className="tooltip"
          style={{ left: clamp(tooltip.x + 14, 6, f.w - 192), top: clamp(tooltip.y - 82, 6, f.h - 88) }}
        >
          <strong>{scene.cities[tooltip.hub.city].name}</strong>
          <span>{scene.cities[tooltip.hub.city].country}</span>
          <b>
            {format(tooltip.value)} {names[scene.metric].toLowerCase()}
          </b>
        </div>
      )}
      <div className="projection tools">
        <button aria-pressed={!scene.flat} onClick={() => setFlat(false)} title="Globe">
          <Globe2 />
          <span>3D</span>
        </button>
        <button aria-pressed={scene.flat} onClick={() => setFlat(true)} title="Flat map">
          <MapIcon />
          <span>2D</span>
        </button>
        <i />
        <button title="City markers" aria-pressed={!scene.density} onClick={() => setDensity(false)}>
          <Moon /> Map
        </button>
        <button title="Research density" aria-pressed={scene.density} onClick={() => setDensity(true)}>
          <Blend /> Heat
        </button>
      </div>
      <div className="telemetry">
        Cursor <span ref={coords}>—</span> Zoom <b>{zoom.toFixed(1)}×</b>
      </div>
      <div className="zoom tools">
        <div>
          <button title="Zoom in" disabled={zoom >= 32} onClick={() => scaleBy(1.5)}>
            <Plus />
          </button>
          <button
            title="Zoom out"
            disabled={zoom <= (scene.flat ? 1 : 0.57)}
            onClick={() => scaleBy(1 / 1.5)}
          >
            <Minus />
          </button>
        </div>
        <div className="pad">
          {(
            [
              ["North", ChevronUp, 0, 72],
              ["West", ChevronLeft, 72, 0],
              ["East", ChevronRight, -72, 0],
              ["South", ChevronDown, 0, -72],
            ] as const
          ).map(([title, Icon, x, y]) => (
            <button
              key={title}
              title={"Pan " + title}
              onClick={() => {
                beginNavigation();
                pan(x, y);
                drawing.current();
              }}
            >
              <Icon />
            </button>
          ))}
          <button title="Reset view" onClick={() => moveTo(home(scene.flat))}>
            <Scan />
          </button>
        </div>
      </div>
    </>
  );
}
