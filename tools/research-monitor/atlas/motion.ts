import { geoEquirectangular, geoPath, type GeoProjection } from "d3-geo";
import type { Polygon, Position } from "geojson";
import type { World, Frame, Camera } from "./cartography";

const rad = Math.PI / 180;

// World-space coordinates are invariant while the camera rotates.
export function xyz(lon: number, lat: number) {
  const c = Math.cos(lat * rad);
  return [c * Math.cos(lon * rad), c * Math.sin(lon * rad), Math.sin(lat * rad)] as const;
}
export function axes(cam: Camera) {
  return {
    cos: Math.cos(cam.lon * rad),
    sin: Math.sin(cam.lon * rad),
    north: Math.sin(cam.lat * rad),
    up: Math.cos(cam.lat * rad),
  };
}
// Keep long straight borders on the same meridian or parallel at every
// zoom. The source is already split at the date line, including the seam
// at the South Pole, which must never be interpolated through Greenwich.
export function subdivide(ring: Position[]) {
  const out: Position[] = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    const [x, y] = ring[i - 1],
      dx = ring[i][0] - x,
      dy = ring[i][1] - y;
    const n = Math.abs(dx) > 180 ? 1 : Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
    for (let j = 1; j < n; j++) out.push([x + (dx * j) / n, y + (dy * j) / n]);
    out.push(ring[i]);
  }
  return out;
}
function surface(source: Position[][]) {
  const coordinates = source.map(subdivide);
  const polygon: Polygon = { type: "Polygon", coordinates };
  const rings = coordinates.map((ring) => {
    const out = new Float64Array(ring.length * 3);
    for (let i = 0; i < ring.length; i++) out.set(xyz(ring[i][0], ring[i][1]), i * 3);
    return out;
  });
  // A conservative bounding sphere lets us reject islands and offscreen
  // polygons without projecting every coordinate or splitting holes.
  const [x, y, z] = rings[0];
  let bound = 0;
  for (const ring of rings)
    for (let i = 0; i < ring.length; i += 3)
      bound = Math.max(bound, (ring[i] - x) ** 2 + (ring[i + 1] - y) ** 2 + (ring[i + 2] - z) ** 2);
  return { polygon, rings, x, y, z, radius: Math.sqrt(bound) };
}
function prepareGlobe(world: World) {
  const land: ReturnType<typeof surface>[] = [],
    water: typeof land = [];
  for (const { geometry, properties } of world.features) {
    const list = properties.kind === "lake" ? water : land;
    for (const coords of geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates)
      list.push(surface(coords));
  }
  return [land, water];
}
const globes = new WeakMap<World, ReturnType<typeof prepareGlobe>>();

// For the orthographic globe, projecting a front-facing
// vertex only takes two dot products. Let d3 handle spherical clipping and
// winding at the horizon, including the far ends of very large countries.
export function drawGlobe(
  ctx: CanvasRenderingContext2D,
  world: World,
  cam: Camera,
  f: Frame,
  projection: GeoProjection,
  moving: boolean,
) {
  let layers = globes.get(world);
  if (!layers) {
    layers = prepareGlobe(world);
    globes.set(world, layers);
  }
  const { scale: r, cx, cy, w, h } = f;
  const { cos, sin, north, up } = axes(cam);
  const clipped = geoPath(projection, ctx);
  for (const [k, list] of layers.entries()) {
    ctx.fillStyle = k ? "#28323d" : "#101114";
    ctx.strokeStyle = k ? "#AACECB26" : "#989ea956";
    for (const p of list) {
      const bound = p.radius * r;
      if (moving && bound < 0.65) continue;
      const horizontal = cos * p.x + sin * p.y;
      const z = up * horizontal + north * p.z;
      if (z < -p.radius) continue;
      const centerX = cx + r * (cos * p.y - sin * p.x),
        centerY = cy + r * (north * horizontal - up * p.z);
      if (centerX + bound < 0 || centerX - bound > w || centerY + bound < 0 || centerY - bound > h) continue;
      ctx.beginPath();
      if (z <= p.radius) {
        let front = false,
          back = false;
        const ring = p.rings[0];
        for (let i = 0; i < ring.length && !(front && back); i += 3) {
          if (up * (cos * ring[i] + sin * ring[i + 1]) + north * ring[i + 2] > 0) front = true;
          else back = true;
        }
        if (!front) continue;
        if (back) {
          clipped(p.polygon);
          ctx.fill();
          ctx.stroke();
          continue;
        }
      }
      for (const ring of p.rings) {
        let lastX = 0,
          lastY = 0;
        for (let i = 0; i < ring.length - 3; i += 3) {
          const x = cx + r * (cos * ring[i + 1] - sin * ring[i]);
          const y = cy + r * (north * (cos * ring[i] + sin * ring[i + 1]) - up * ring[i + 2]);
          if (!i) ctx.moveTo(x, y);
          else if (moving && (x - lastX) ** 2 + (y - lastY) ** 2 < 1) continue;
          else ctx.lineTo(x, y);
          lastX = x;
          lastY = y;
        }
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }
  }
}

// In an equirectangular projection panning and zooming are affine.
// The world paths are reused even when the camera crosses the date line.
function flatLayers(world: World) {
  const projection = geoEquirectangular().scale(1).translate([0, 0]).precision(0);
  const layers = [new Path2D(), new Path2D()];
  // Path2D accumulates subpaths without a beginPath operation.
  const paths = layers.map((layer) => geoPath(projection, Object.assign(layer, { beginPath() {} })));
  for (const ft of world.features) paths[ft.properties.kind === "lake" ? 1 : 0](ft);
  return layers;
}
function paintFlat(ctx: CanvasRenderingContext2D, layers: Path2D[], width: number) {
  ctx.lineJoin = "round";
  ctx.lineWidth = width;
  for (const [i, path] of layers.entries()) {
    ctx.fillStyle = i ? "#28323d" : "#101114";
    ctx.strokeStyle = i ? "#AACECB26" : "#81889888";
    ctx.fill(path);
    ctx.stroke(path);
  }
}
function flatTexture(layers: Path2D[]) {
  const image = document.createElement("canvas");
  image.width = 2048;
  image.height = image.width / 2;
  const ctx = image.getContext("2d")!,
    scale = image.width / (2 * Math.PI);
  ctx.translate(image.width / 2, image.height / 2);
  ctx.scale(scale, scale);
  paintFlat(ctx, layers, 1 / scale);
  return image;
}
const maps = new WeakMap<World, { layers: Path2D[]; image?: HTMLCanvasElement }>();
export function drawFlat(
  ctx: CanvasRenderingContext2D,
  world: World,
  cam: Camera,
  f: Frame,
  moving: boolean,
) {
  let map = maps.get(world);
  if (!map) {
    map = { layers: flatLayers(world) };
    maps.set(world, map);
  }
  const { cx, cy, scale: r } = f;
  const width = Math.PI * 2,
    left = -Math.PI,
    top = left / 2;
  const raster = moving && width * r <= 3072;
  ctx.save();
  ctx.translate(cx, cy + cam.lat * rad * r);
  ctx.scale(r, r);
  ctx.beginPath();
  ctx.rect(left, top, width, Math.PI);
  ctx.clip();
  ctx.fillStyle = "#222d36";
  ctx.fill();
  ctx.translate(-cam.lon * rad, 0);
  for (let copy = 0; copy < 2; copy++) {
    if (raster) ctx.drawImage((map.image ??= flatTexture(map.layers)), left, top, width, Math.PI);
    else paintFlat(ctx, map.layers, 0.65 / r);
    if (!cam.lon) break;
    ctx.translate(Math.sign(cam.lon) * width, 0);
  }
  ctx.restore();
}
