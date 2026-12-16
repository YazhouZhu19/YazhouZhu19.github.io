import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { readSnapshotFile } from "./snapshot-files";
import { analyzeResearch } from "../lib/integrated-analysis";
import { analyzePaperCodeLinks } from "../lib/paper-code-links";
import { readSignalArchiveFile } from "./signal-archive";
import type { Paper } from "../lib/types";
import history from "../data/analysis-history.json" with { type: "json" };
import { inputSnapshotDay } from "./analysis-date";
import { comparisonBounds, compareSource, hasPaperTrail } from "../lib/analysis-comparison";
import { readHistoryPacks } from "./research-history-files";
const data = await readSnapshotFile("data/papers.json");
const signals = await readSignalArchiveFile("data/research-signals.json");
const { fingerprints } = await readHistoryPacks();
const result = analyzeResearch({
  papers: data.papers as Paper[],
  signals: signals.records,
  asOf: inputSnapshotDay(data.collectedAt, signals.generatedAt),
});
const paperCodeLinks = analyzePaperCodeLinks({
  papers: data.papers as Paper[],
  signals: signals.records,
  asOf: result.asOf,
});
const payload = {
  exportVersion: "2026-12-16-offline-v4",
  paperStatus: data.status,
  bounds: comparisonBounds(result.asOf),
  comparisons: Object.fromEntries(
    result.directions.map((d) => [
      d.id,
      (["paper", "github", "news"] as const).map((kind) => ({
        kind,
        ...compareSource(d.comparison!, result.comparison!, kind),
      })),
    ]),
  ),
  paperTrail: result.niches.filter(hasPaperTrail).map((n) => n.id),
  history,
  historyFingerprints: fingerprints,
  result,
  paperCodeLinks,
  collectedAt: data.collectedAt,
  signalsGeneratedAt: signals.generatedAt,
  inputPapers: data.papers.length,
  inputSignals: signals.records.length,
  sourceStates: signals.sources.map(({ name, status, lastSuccessAt }) => ({ name, status, lastSuccessAt })),
};
// JSON is text in a script element. Escape HTML delimiters and Unicode line separators.
const json = JSON.stringify(payload)
  .replace(/</g, "\\u003c")
  .replace(/>/g, "\\u003e")
  .replace(/&/g, "\\u0026")
  .replace(/\u2028/g, "\\u2028")
  .replace(/\u2029/g, "\\u2029");
const template = await readFile("scripts/templates/integrated-analysis-offline.html", "utf8");
if (template.split("__ANALYSIS_DATA__").length !== 2)
  throw new Error("Expected exactly one data placeholder");
const output = resolve(process.argv[2] || "../../../OEVRYN-分析-多年积累与证据.html");
await writeFile(
  output,
  template.replace("__ANALYSIS_DATA__", () => json),
);
console.log(
  JSON.stringify(
    {
      output,
      bytes: Buffer.byteLength(template.replace("__ANALYSIS_DATA__", () => json)),
      directions: result.directions.length,
      niches: result.niches.length,
      qualified: result.niches.filter((n) => n.ready).length,
      historyDirections: history.directions.length,
      historyPapers: history.enrichedPaperCount,
      historySufficient: history.directions.filter((d) => d.evidenceStatus === "sufficient").length,
      associations: paperCodeLinks.stats,
    },
    null,
    2,
  ),
);
