import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Atlas } from "../atlas/model";

test("distributed index has valid references, city centers, unique works and no contact fields", () => {
  const source = readFileSync(new URL("../public/atlas-data/index.json", import.meta.url), "utf8");
  const index: Atlas = JSON.parse(source);
  assert.ok(index.papers.length > 0 && index.papers.length <= index.total);
  assert.equal(index.papers.length, new Set(index.papers.map((p) => p.id)).size);
  assert.doesNotMatch(source, /[\w.+%-]+@[\w.-]+\.[a-z]{2,}/i);
  for (const c of index.cities) {
    assert.ok(c.name && c.country && Number.isFinite(c.lat) && Number.isFinite(c.lon));
    assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180);
  }
  for (const row of index.institutions) assert.ok(row.name && index.cities[row.city]);
  for (const p of index.papers) {
    assert.ok(p.date <= index.asOf && p.title && p.groups.length);
    assert.equal(p.groups.length, new Set(p.groups.map((g) => g.institution)).size);
    assert.equal(new URL(p.url).protocol, "https:");
    for (const g of p.groups) {
      assert.ok(index.institutions[g.institution] && g.authors.length);
      assert.equal(new Set(g.authors).size, g.authors.length);
    }
  }
});
