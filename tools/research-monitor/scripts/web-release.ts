import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  parseAnalysisManifestV2,
  parseAnalysisTransport,
  stableAnalysisContent,
} from "../lib/analysis-transport";
import { webDataUrl } from "./web-config";
import { atlasLimit, verifyAtlas } from "./atlas-build";

type Source = {
  base: string;
  directory?: string;
  webRevision: string;
  runId: string;
};
const sha256 = (body: Buffer | string) => createHash("sha256").update(body).digest("hex");
const json = (body: Buffer) => JSON.parse(body.toString("utf8"));

async function download(url: URL, limit: number) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(30_000),
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status} fetching ${url.pathname}`);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const reader = response.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      throw new Error(`Oversize response for ${url.pathname}`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Pin the public edition and both analysis bootstraps to one data deployment.
 * Web builds never fetch source archives, import collectors or rerun the analysis. */
export async function installWebRelease(output: string, source: Source) {
  const base = webDataUrl(source.base);
  async function read(path: string, digest: string | null, limit = 16 * 1024 ** 2): Promise<Buffer> {
    if (path !== "deployment.json" && (typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest)))
      throw new Error(`Missing digest for ${path}`);
    const url = new URL(path, base);
    if (digest) url.searchParams.set("v", digest);
    for (let attempt = 0; ; attempt++) {
      if (!digest || attempt) url.searchParams.set("verify", String(Date.now()));
      try {
        const bytes = source.directory
          ? await readFile(join(source.directory, path))
          : await download(url, limit);
        if (bytes.length > limit || (digest && sha256(bytes) !== digest))
          throw new Error(`Invalid data release file: ${path}`);
        return bytes;
      } catch (error) {
        if (source.directory || attempt === 2) throw error;
        await sleep(1000 * (attempt + 1));
      }
    }
  }
  const deployment = json(await read("deployment.json", null, 8192));
  assert.equal(deployment.schemaVersion, 2);
  assert.ok(deployment.sourceRevision && deployment.role !== "web", "Expected a data publication");
  const [editionBytes, manifestBytes, packed, legacy, atlas, integrity] = await Promise.all([
    read("data/folio-edition.json", deployment.folioEditionSha256, 512 * 1024),
    read("data/analysis-manifest-v2.json", deployment.analysisManifestV2Sha256, 8192),
    read("data/analysis-summary-v2.json", deployment.analysisSnapshotV2Sha256, 2 * 1024 ** 2),
    read("data/analysis-summary.json", deployment.analysisSnapshotSha256, 8 * 1024 ** 2),
    deployment.atlasSha256 === undefined
      ? undefined
      : read("data/atlas-index.json", deployment.atlasSha256, atlasLimit),
    deployment.integrityReportSha256 === undefined
      ? undefined
      : read("data/integrity-report.json", deployment.integrityReportSha256, 32 * 1024 ** 2),
  ]);
  const edition = json(editionBytes);
  if (edition.integrityReportSha256 !== undefined)
    assert.equal(
      edition.integrityReportSha256,
      deployment.integrityReportSha256,
      "Mismatched integrity report digest",
    );
  const manifest = parseAnalysisManifestV2(json(manifestBytes));
  const snapshot = parseAnalysisTransport(json(packed));
  const { states: _states, ...signals } = snapshot.sources.signals;
  assert.deepEqual(json(legacy), snapshot);
  assert.deepEqual(manifest.sources, { papers: snapshot.sources.papers, signals });
  assert.equal(manifest.snapshotSha256, deployment.analysisSnapshotV2Sha256);
  assert.equal(manifest.snapshotBytes, packed.length);
  assert.equal(manifest.contentSha256, deployment.analysisContentSha256);
  assert.equal(sha256(stableAnalysisContent(snapshot)), manifest.contentSha256);
  assert.equal(manifest.sources.papers.manifestSha256, deployment.compactPapersSha256);
  assert.equal(signals.manifestSha256, deployment.signalsManifestSha256);
  assert.equal(manifest.generatedAt, snapshot.generatedAt);
  assert.equal(manifest.ruleVersion, snapshot.result.version);
  assert.equal(manifest.asOf, snapshot.result.asOf);
  assert.equal(edition.generatedAt, snapshot.generatedAt);
  assert.equal(edition.asOf, manifest.asOf);
  assert.equal(edition.archive.papers, deployment.paperCount);
  assert.equal(edition.archive.signals, deployment.signalCount);
  assert.equal(edition.archive.collectedAt, deployment.collectedAt);
  assert.equal(edition.archive.signalsGeneratedAt, deployment.signalsGeneratedAt);
  assert.equal(edition.archive.papers, snapshot.sources.papers.totalStored);
  assert.equal(edition.archive.signals, signals.totalStored);
  assert.equal(edition.archive.collectedAt, snapshot.sources.papers.collectedAt);
  assert.equal(edition.archive.signalsGeneratedAt, signals.generatedAt);
  assert.equal(edition.counts.papers, snapshot.result.historyTotal);
  assert.deepEqual(edition.totals, snapshot.result.totals);

  const files = new Map<string, Buffer>([
    ["folio-edition.json", editionBytes],
    ["data/folio-edition.json", editionBytes],
    ["analysis-bootstrap-manifest-v2.json", manifestBytes],
    ["data/analysis-manifest-v2.json", manifestBytes],
    ["analysis-bootstrap-v2.json", packed],
    ["analysis-bootstrap.json", legacy],
  ]);
  // Pages excludes dist/data to preserve the frozen compatibility URLs.
  // Older releases lack an atlas entirely and keep the bundled map edition.
  if (atlas) {
    verifyAtlas(atlas, edition, deployment.folioEditionSha256);
    files.set("data/atlas-index.json", atlas);
  }
  // Preserve a verified copy for when the newer data deployment is unreachable.
  if (integrity) {
    const report = json(integrity);
    assert.equal(report.schemaVersion, 1);
    assert.ok(
      report.counts?.paper &&
        report.counts?.github &&
        Array.isArray(report.checks) &&
        Array.isArray(report.records),
      "Invalid integrity report",
    );
    assert.equal(
      report.counts.paper.retained,
      deployment.paperCount,
      "Integrity report paper count mismatch",
    );
    assert.equal(report.collectedAt, deployment.collectedAt, "Integrity report collection mismatch");
    for (const kind of ["paper", "github"]) {
      const { before, retained, removed } = report.counts[kind];
      assert.equal(before, retained + removed, "Integrity report total mismatch");
      for (const state of ["removed", "review"]) {
        const decisions = report.records.filter(
          (r: { kind: string; state: string }) => r.kind === kind && r.state === state,
        );
        assert.equal(
          decisions.length,
          report.counts[kind][state],
          "Integrity report decision count mismatch",
        );
      }
    }
    for (const check of report.checks) {
      const coverage = [check.checked, check.missing, check.failed, check.pending];
      assert.ok(
        coverage.every((value) => Number.isSafeInteger(value) && value >= 0) &&
          coverage.reduce((sum, n) => sum + n, 0) === check.total,
        "Invalid integrity coverage",
      );
    }
    // Only fixed, hash-pinned companions may accompany the report. Never let the
    // published JSON select a network destination or an output path.
    const gitObject = (value: unknown) =>
      value === null || (typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value));
    for (const [field, sourceFile, mirror, width] of [
      ["repositoryAudit", "repository-audit", "repositories", 9],
      ["implementationAudit", "implementation-audit", "implementations", 16],
    ] as const) {
      const manifest = report[field];
      if (manifest == null) continue;
      const bytes = await read(`data/${sourceFile}.json`, manifest.sha256, 32 * 1024 ** 2);
      const rows = json(bytes);
      assert.ok(
        bytes.length === manifest.bytes &&
          Array.isArray(rows) &&
          rows.length === manifest.total &&
          rows.every(
            (row) =>
              Array.isArray(row) &&
              (row.length === width ||
                (field === "implementationAudit" &&
                  row.length === 17 &&
                  manifest.verification &&
                  typeof row[16]?.large === "boolean" &&
                  Array.isArray(row[16].links) &&
                  ["executed", "attempted", "syntax-only", "not-run"].includes(row[16].run) &&
                  (row[16].run === "not-run"
                    ? !row[16].runtime
                    : row[16].runtime?.revision &&
                      row[16].runtime?.oid &&
                      gitObject(row[16].runtime.revision) &&
                      gitObject(row[16].runtime.oid) &&
                      /^[a-f0-9]{64}$/.test(row[16].runtime.sha256)))) &&
              (field !== "implementationAudit" || [row[3], row[4], row[11], row[15]].every(gitObject)),
          ),
        `Invalid ${field} companion`,
      );
      if (field === "implementationAudit" && manifest.verification) {
        const checked = rows.filter((r) => r[16]);
        const v = manifest.verification;
        assert.ok(
          v.total === checked.length &&
            v.large === checked.filter((r) => r[16].large).length &&
            v.removed === checked.filter((r) => r[14] === "removed").length &&
            ["executed", "attempted", "syntax-only", "not-run"].every(
              (k) => v[k] === checked.filter((r) => r[16].run === k).length,
            ),
          "Verification summary mismatch",
        );
      }
      files.set(`integrity/${mirror}.json`, bytes);
    }
    files.set("integrity/report.json", integrity);
  }
  files.set(
    "atlas-data/index.json",
    atlas ?? (await readFile(new URL("../public/atlas-data/index.json", import.meta.url))),
  );
  const buckets = Object.entries<string>(edition.abstracts);
  for (const [path] of buckets)
    if (!/^folio-abstracts\/[0-3][a-f0-9]\.json$/.test(path))
      throw new Error("Invalid Folio abstract filename");
  const catalogs = { papers: "folio-papers.json", repos: "folio-github.json", news: "folio-news.json" };
  for (const [kind, name] of Object.entries(catalogs)) {
    const path = "data/" + name;
    const bytes = await read(path, edition.hashes[kind]);
    const rows = json(bytes);
    assert.ok(Array.isArray(rows));
    assert.equal(rows.length, edition.counts[kind]);
    assert.deepEqual(rows.slice(0, 5), edition[kind]);
    if (kind === "papers") {
      const referenced = new Set(rows.map((row) => row.abstractFile));
      assert.deepEqual(referenced, new Set(Object.keys(edition.abstracts)));
    }
    files.set(path, bytes);
  }
  // Bound concurrent requests and verify every referenced abstract before publishing.
  for (let i = 0; i < buckets.length; i += 6) {
    await Promise.all(
      buckets.slice(i, i + 6).map(async ([path, digest]) => {
        const bytes = await read("data/" + path, digest, 4 * 1024 ** 2);
        files.set("data/" + path, bytes);
      }),
    );
  }

  const metadata = {
    ...deployment,
    role: "web",
    sourceRevision: source.webRevision,
    runId: source.runId,
    dataBaseUrl: base,
    dataRevision: deployment.sourceRevision,
    dataRunId: deployment.runId,
  };
  await mkdir(join(output, "data", "folio-abstracts"), { recursive: true });
  await mkdir(join(output, "atlas-data"), { recursive: true });
  if (integrity) await mkdir(join(output, "integrity"), { recursive: true });
  // Use the same fallback URLs under vite preview and the assembled Pages site.
  await mkdir(join(output, "folio-cache", "folio-abstracts"), { recursive: true });
  for (const [path, bytes] of [...files]) {
    if (path.startsWith("data/folio-") && path !== "data/folio-edition.json")
      files.set(path.replace(/^data\//, "folio-cache/"), bytes);
  }
  await Promise.all(Array.from(files, ([path, bytes]) => writeFile(join(output, path), bytes)));
  await writeFile(join(output, "deployment.json"), JSON.stringify(metadata, null, 2) + "\n");
  console.log(
    `Verified ${buckets.length} abstract groups, three catalogs and analysis for data revision ${metadata.dataRevision}`,
  );
}
