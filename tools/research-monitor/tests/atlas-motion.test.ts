import assert from "node:assert/strict";
import test from "node:test";
import { geoOrthographic } from "d3-geo";
import { axes, subdivide, xyz } from "../atlas/motion";

test("cached globe coordinates agree with the map projection at high zoom and across the date line", () => {
  for (const [lon, lat] of [
    [179, 60],
    [-179, -86],
    [0, 0],
    [50, 38],
  ]) {
    const { cos, sin, north, up } = axes({ lon, lat, zoom: 32 });
    const radius = 16000;
    const project = geoOrthographic().scale(radius).translate([720, 450]).rotate([-lon, -lat]);
    for (const [east, degree] of [
      [180, 30],
      [-179, 89],
      [-180, -60],
      [0, 90],
      [35, -12],
    ]) {
      const [a, b, c] = xyz(east, degree);
      const [x, y] = project([east, degree])!;
      assert.ok(Math.abs(x - 720 - radius * (cos * b - sin * a)) < 1e-8);
      assert.ok(Math.abs(y - 450 - radius * (north * (cos * a + sin * b) - up * c)) < 1e-8);
    }
  }
});

test("long parallels stay at the same latitude and the polar seam stays intact", () => {
  const border = [
    [-122.789, 48.993],
    [-95.398, 48.993],
  ];
  const points = subdivide(border);
  assert.deepEqual(points[0], border[0]);
  assert.deepEqual(points.at(-1), border[1]);
  assert.ok(points.every(([lon, lat], i) => lat === 48.993 && (!i || Math.abs(lon - points[i - 1][0]) <= 1)));
  const seam = [
    [180, -89.999],
    [-180, -89.999],
  ];
  assert.deepEqual(subdivide(seam), seam);
});
