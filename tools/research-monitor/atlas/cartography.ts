import { axes, drawFlat, drawGlobe, xyz } from "./motion";
import { geoDistance, geoEquirectangular, geoInterpolate, geoOrthographic } from "d3-geo";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { City, Hub, Link, Metric } from "./model";

export type World = FeatureCollection<Polygon | MultiPolygon, { kind: "country" | "lake"; name: string }>;
type Point = [number, number];
export type Camera = { lon: number; lat: number; zoom: number };
export const home = (flat: boolean): Camera => ({ lon: flat ? 0 : 50, lat: flat ? 0 : 38, zoom: 1 });
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const wrap = (n: number) => ((((n + 180) % 360) + 360) % 360) - 180;
export type Pin = { x: number; y: number; r: number; hub: Hub; value: number };
export type Scene = {
  world: World;
  cities: City[];
  hubs: Hub[];
  links: Link[];
  metric: Metric;
  flat: boolean;
  density: boolean;
  drawer: boolean;
  labels: boolean;
  focus: number | null;
  partner: number | null;
};
export function targetCamera({ focus, partner, flat, cities }: Scene): Camera {
  if (focus === null) return home(flat);
  const from = cities[focus];
  if (partner === null) return { lon: from.lon, lat: from.lat, zoom: flat ? 4 : 2.25 };
  const to = cities[partner];
  const a: Point = [from.lon, from.lat],
    b: Point = [to.lon, to.lat];
  if (flat) {
    const dx = wrap(to.lon - from.lon),
      dy = to.lat - from.lat;
    return {
      lon: wrap(from.lon + dx / 2),
      lat: from.lat + dy / 2,
      zoom: clamp(123 / Math.max(Math.abs(dx) / 2, Math.abs(dy), 1), 1, 18),
    };
  }
  const [lon, lat] = geoInterpolate(a, b)(0.5);
  return { lon, lat, zoom: clamp(0.68 / Math.sin(geoDistance(a, b) / 2), 1, 12) };
}
export type Frame = { w: number; h: number; scale: number; cx: number; cy: number; dpr: number };

export const colors = { papers: "#00ec86", institutions: "#14dfff", teams: "#ffa251" };
const tau = Math.PI * 2;
function disk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string | CanvasGradient,
  stroke?: string,
  width = 1,
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

export function frame(
  w: number,
  h: number,
  zoom: number,
  flat: boolean,
  drawer: boolean,
  pair: boolean,
): Frame {
  const dpr = Math.min(devicePixelRatio || 1, 2.5);
  const mobile = w < 760;
  const reserve = drawer && !mobile ? clamp(w * 0.27, 345, 420) + 32 : 0;
  const cx = (w - reserve) / 2 + (reserve ? 28 : 0),
    cy = drawer && mobile ? h * 0.296 : h * (pair || flat ? 0.49 : mobile ? 0.465 : 0.59);
  const radius = flat
    ? Math.min(((w - reserve) * 0.965) / tau, (h * 0.855) / Math.PI)
    : Math.min((w - reserve) * (mobile ? 0.69 : 0.52), h * (mobile ? 0.42 : 0.575));
  // Keep both ends of an intercity link inside the map above the mobile sheet.
  const available = mobile && drawer ? 0.128 * h : 0.404 * h;
  const fit = flat ? Math.min(radius, available * 0.9) : Math.min((w - reserve) * 0.38, available);
  return { w, h, dpr, cx, cy, scale: (pair ? fit : radius) * zoom };
}

export function fitCanvas(c: HTMLCanvasElement, f: Frame) {
  const { w, h, dpr } = f;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

// Lighting is independent of orientation. Reuse two small textures as the
// camera pans or zooms instead of evaluating full-screen gradients per frame.
let sky: { back: HTMLCanvasElement; front: HTMLCanvasElement } | undefined;
function atmosphere() {
  if (sky) return sky;
  const back = document.createElement("canvas"),
    front = document.createElement("canvas");
  const r = 300,
    c = r * 1.13;
  back.width = back.height = Math.round(c * 2);
  front.width = front.height = r * 2;
  const ctx = back.getContext("2d")!;
  const glow = ctx.createRadialGradient(c, c, r * 0.99, c, c, c);
  glow.addColorStop(0, "#2361943d");
  glow.addColorStop(1, "#20345e00");
  disk(ctx, c, c, c, glow);
  const ocean = ctx.createLinearGradient(0, c - r, 0, c + r);
  ocean.addColorStop(0, "#192038");
  ocean.addColorStop(0.3, "#2c373f");
  ocean.addColorStop(0.76, "#25303a");
  ocean.addColorStop(1, "#151d2b");
  disk(ctx, c, c, r, ocean);
  const light = front.getContext("2d")!;
  const shading = light.createRadialGradient(r, r, r * 0.57, r, r, r);
  shading.addColorStop(0, "#00010b00");
  shading.addColorStop(0.86, "#01031326");
  shading.addColorStop(1, "#03051899");
  disk(light, r, r, r, shading);
  sky = { back, front };
  return sky;
}
export function drawGeography(
  ctx: CanvasRenderingContext2D,
  world: World,
  flat: boolean,
  cam: Camera,
  f: Frame,
  moving = false,
) {
  const { cx, cy, scale: r } = f;
  const projection = (
    flat
      ? geoEquirectangular().center([0, cam.lat]).rotate([-cam.lon, 0])
      : geoOrthographic().rotate([-cam.lon, -cam.lat])
  )
    .translate([cx, cy])
    .scale(r)
    .precision(moving ? 0 : 0.5);
  if (flat) {
    drawFlat(ctx, world, cam, f, moving);
    return projection;
  }
  const sky = atmosphere();
  const width = r * 2.26;
  ctx.drawImage(sky.back, cx - width / 2, cy - width / 2, width, width);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineWidth = 0.65;
  drawGlobe(ctx, world, cam, f, projection, moving);
  ctx.restore();
  ctx.drawImage(sky.front, cx - r, cy - r, r * 2, r * 2);
  disk(ctx, cx, cy, r, "transparent", "#37517366", 0.85);
  return projection;
}

type Curve = { start: Pin; end: Pin; x: number; y: number };
export function curvePoint(c: Curve, t: number): Point {
  const s = 1 - t;
  return [
    s * s * c.start.x + 2 * t * s * c.x + t * t * c.end.x,
    s * s * c.start.y + 2 * t * s * c.y + t * t * c.end.y,
  ];
}
const sprites = new Map<string, HTMLCanvasElement>();
function heatSprite(color: string, r: number) {
  const key = color + r;
  let stamp = sprites.get(key);
  if (!stamp) {
    stamp = document.createElement("canvas");
    stamp.width = stamp.height = r * 2;
    const ctx = stamp.getContext("2d")!,
      halo = ctx.createRadialGradient(r, r, 0, r, r, r);
    halo.addColorStop(0, color + "b0");
    halo.addColorStop(0.3, color + "54");
    halo.addColorStop(1, color + "00");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, r * 2, r * 2);
    sprites.set(key, stamp);
  }
  return stamp;
}
function prepareCities(cities: City[]) {
  return cities.map((city) => xyz(city.lon, city.lat));
}
const locations = new WeakMap<City[], ReturnType<typeof prepareCities>>();
export function drawResearch(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  cam: Camera,
  f: Frame,
  project: ReturnType<typeof drawGeography>,
  moving = false,
) {
  const { cities, hubs, links, metric, flat, focus, labels } = scene;
  const { w, h, scale } = f;
  const color = colors[metric],
    small = w < 600;
  const pins: Pin[] = [];
  const lookup: (Pin | undefined)[] = new Array(cities.length);
  let positions = locations.get(cities);
  if (!positions) {
    positions = prepareCities(cities);
    locations.set(cities, positions);
  }
  const { cos, sin, north, up } = axes(cam);
  const magnify = (small ? 0.82 : 1) * clamp(1 + Math.log2(cam.zoom) * 0.2, 0.8, 1.7);
  for (const hub of hubs) {
    let x: number, y: number;
    if (flat) {
      const c = cities[hub.city];
      [x, y] = project([c.lon, c.lat])!;
    } else {
      const [a, b, c] = positions[hub.city];
      const v = cos * a + sin * b;
      if (up * v + north * c < Math.sin(0.007)) continue;
      x = f.cx + scale * (cos * b - sin * a);
      y = f.cy + scale * (north * v - up * c);
    }
    const value = hub[metric].length;
    const r = (2.25 + Math.log2(value) * 0.53) * magnify;
    const pin = { x, y, r, hub, value };
    lookup[hub.city] = pin;
    if (x >= -15 && x <= w + 15 && y >= -15 && y <= h + 15) pins.push(pin);
  }
  // Keep strong local ties and reserve room for long-distance links.
  const paths: Curve[] = [];
  let local = 0;
  for (const { a, b, count } of links) {
    if (focus !== null && a !== focus && b !== focus) continue;
    const start = lookup[a],
      end = lookup[b];
    if (!start || !end) continue;
    const dx = end.x - start.x,
      dy = end.y - start.y,
      len = Math.hypot(dx, dy);
    if (len < 10 || (flat && Math.abs(dx) > Math.PI * scale)) continue;
    if (
      Math.max(start.x, end.x) < -len * 0.4 ||
      Math.min(start.x, end.x) > w + len * 0.4 ||
      Math.max(start.y, end.y) < -len * 0.4 ||
      Math.min(start.y, end.y) > h + len * 0.4
    )
      continue;
    if (len < Math.min(135, scale * 0.45) && focus === null && ++local > 65) continue;
    const side = dx > 0 ? 1 : -1;
    const x = (start.x + end.x) / 2 + dy * 0.21 * side,
      y = (start.y + end.y) / 2 - dx * 0.21 * side;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.quadraticCurveTo(x, y, end.x, end.y);
    ctx.lineWidth = 0.46 + Math.min(0.78, count * 0.032);
    ctx.strokeStyle = focus !== null ? "#38c6ffdb" : "#228de3";
    ctx.globalAlpha = focus !== null ? 0.84 : Math.min(0.62, 0.21 + Math.sqrt(count) * 0.05);
    ctx.stroke();
    paths.push({ start, end, x, y });
    if (paths.length >= (small ? 110 : 240)) break;
  }
  ctx.globalAlpha = 1;
  if (scene.density) ctx.globalCompositeOperation = "lighter";
  for (let i = pins.length - 1; i >= 0; i--) {
    const { x, y, r, hub } = pins[i];
    if (scene.density) {
      if (moving) {
        // Draw cached stamps 1:1 instead of resampling thousands of soft gradients.
        const size = Math.round(r * 2.5) * 2;
        ctx.drawImage(heatSprite(color, size), Math.round(x) - size, Math.round(y) - size);
      } else {
        const size = r * 5;
        ctx.drawImage(heatSprite(color, 64), x - size, y - size, size * 2, size * 2);
      }
    } else {
      disk(ctx, x, y, r + 0.9, "#010308");
      disk(ctx, x, y, r - 0.48, color);
    }
    if (focus === hub.city) disk(ctx, x, y, r + 6, "transparent", "#fff", 1.5);
  }
  if (scene.density) ctx.globalCompositeOperation = "source-over";
  if (labels) {
    const prominent = pins.slice(0, 40);
    const rects: number[][] = [];
    const candidates =
      focus == null
        ? pins
        : [...pins].sort((a, b) => Number(b.hub.city === focus) - Number(a.hub.city === focus));
    const max = small ? 8 : clamp(Math.floor(w / 58), 9, 26);
    ctx.font = "500 " + (small ? 9.5 : 10.5) + 'px "Helvetica Neue", Arial, sans-serif';
    ctx.textBaseline = "middle";
    for (const pin of candidates) {
      if (rects.length >= max) break;
      const { x, y, r, hub } = pin;
      if (rects.some(([a, b]) => Math.hypot(x - a, y - b) < (small ? 46 : 60))) continue;
      const name = cities[hub.city].name.toUpperCase();
      const tw = ctx.measureText(name).width;
      const left = x > f.cx;
      for (const [dir, yoff] of [
        [left ? 1 : -1, -1],
        [left ? 1 : -1, 1],
        [left ? -1 : 1, -1],
        [left ? -1 : 1, 1],
      ]) {
        const tx = x + dir * (r + 16),
          ty = y + yoff * (r + 13);
        const l = tx + (dir < 0 ? -tw : 0),
          right = l + tw;
        if (
          l < (small ? 5 : 50) ||
          right > w - (small ? 5 : 58) ||
          ty < 63 ||
          ty > h - 52 ||
          (l < 350 && ty > h - 160)
        )
          continue;
        if (rects.some(([, , a, b, c]) => Math.abs(ty - c) < 28 && right > a - 18 && l < b + 18)) continue;
        if (
          prominent.some(
            (other) =>
              other !== pin && Math.abs(other.y - ty) < 11 && other.x >= l - 7 && other.x <= right + 7,
          )
        )
          continue;
        ctx.beginPath();
        ctx.moveTo(x + dir * r * 0.74, y + yoff * r * 0.74);
        ctx.lineTo(tx - dir * 5, ty);
        ctx.lineTo(tx - dir * 2, ty);
        ctx.strokeStyle = "#9caac574";
        ctx.lineWidth = 0.75;
        ctx.stroke();
        ctx.textAlign = dir > 0 ? "left" : "right";
        ctx.lineWidth = 3.7;
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#06070adc";
        ctx.strokeText(name, tx, ty);
        ctx.fillStyle = hub.city === focus ? "#fff4b8" : "#bac5d1";
        ctx.fillText(name, tx, ty);
        rects.push([x, y, l, right, ty]);
        break;
      }
    }
  }
  return { pins, paths };
}
