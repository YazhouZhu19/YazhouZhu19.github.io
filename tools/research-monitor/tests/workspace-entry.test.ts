import assert from "node:assert/strict";
import test from "node:test";
import { isAdvancedWorkspace } from "../lib/workspace-entry";

for (const entry of ["/research-monitor/", "/research-monitor/en/"]) {
  const base = `https://web.example${entry}`;
  test(`Folio routes and explicit advanced workspace at ${entry}`, () => {
    for (const hash of [
      "",
      "#/",
      "#main",
      "#/overview",
      "#/papers",
      "#/papers/overview",
      "#/papers/library",
      "#/open",
      "#/github",
      "#/news",
      "#/analysis",
      "#/analysis?",
      "#/outlook",
      "#/authors",
      "#/saved",
      ...["main", "review", "time", "prior"].flatMap((tab) => [`#/analysis/${tab}`, `#/analysis/${tab}/2`]),
    ]) {
      assert.equal(isAdvancedWorkspace(new URL(base + hash)), false, hash);
      assert.equal(isAdvancedWorkspace(new URL(base + "?workspace=advanced" + hash)), true, hash);
    }
  });

  test(`Shared advanced routes and filter hashes are retained at ${entry}`, () => {
    for (const hash of [
      "#/papers/leads",
      "#/teams",
      "#/sources",
      "#/papers/library?days=all&q=Atlas",
      "#/github?sort=stars",
      "#/news?tab=library",
      "#/analysis?scope=all",
      "#/outlook?scope=all",
    ]) {
      assert.equal(isAdvancedWorkspace(new URL(base + hash)), true, hash);
    }
  });
}
