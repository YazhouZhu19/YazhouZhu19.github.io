import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { encodeAnalysisTransport } from "../lib/analysis-transport";
import { monitorDataSchema } from "../lib/public-data-schema";
import { normalizeRecord } from "../lib/record";
import { emptyResearchSignalsData } from "../lib/research-signals";
import { createAnalysisSnapshot } from "../scripts/analysis-snapshot";
import { createAnalysisManifestV2 } from "../scripts/analysis-transport";
import { copyAtlas } from "../scripts/atlas-build";
import { writeFolioEdition } from "../scripts/folio-edition";
import { verifyLegacyData } from "../scripts/legacy-web-data";
import { webDataUrl } from "../scripts/web-config";
import { installWebRelease } from "../scripts/web-release";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const date = "2026-12-16T12:00:00.000Z";
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "web-release-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, "published");
  const paper = normalizeRecord(
    {
      id: "web-paper",
      title: "Deep learning for brain MRI segmentation",
      abstract: "A U-Net segments tumors in brain MRI scans.",
      source: "Europe PMC",
      status: "published",
      url: "https://example.org/paper",
      publishedAt: "2026-11-30",
      firstSeenAt: date,
      authors: [],
      doi: null,
      provenance: [],
    },
    date,
  );
  const papers = monitorDataSchema.parse({
    totalStored: 1,
    papers: [paper],
    collectedAt: date,
    lastSuccessfulSync: date,
    runs: [],
    queryRuns: [],
    coverage: "Fixture",
    status: "ok",
  });
  const snapshot = createAnalysisSnapshot({
    papers,
    signals: emptyResearchSignalsData(date),
    generatedAt: date,
    paperManifestSha256: sha("papers"),
    signalsManifestSha256: sha("signals"),
  });
  const packed = JSON.stringify(encodeAnalysisTransport(snapshot));
  const manifest = createAnalysisManifestV2(snapshot, packed);
  const deployment = {
    schemaVersion: 2,
    sourceRevision: "data-commit",
    runId: "12",
    paperCount: 1,
    signalCount: 0,
    collectedAt: date,
    signalsGeneratedAt: date,
    compactPapersSha256: sha("papers"),
    signalsManifestSha256: sha("signals"),
    analysisSnapshotSha256: sha(JSON.stringify(snapshot)),
    analysisContentSha256: manifest.contentSha256,
    analysisSnapshotV2Sha256: sha(packed),
    analysisManifestV2Sha256: sha(JSON.stringify(manifest)),
    folioEditionSha256: await writeFolioEdition(directory, snapshot, papers.papers, []),
  };
  const file = (name: string) => join(directory, "data", name);
  await writeFile(file("analysis-summary.json"), JSON.stringify(snapshot));
  await writeFile(file("analysis-summary-v2.json"), packed);
  await writeFile(file("analysis-manifest-v2.json"), JSON.stringify(manifest));
  await writeFile(join(directory, "deployment.json"), JSON.stringify(deployment));
  const edition = JSON.parse(await readFile(file("folio-edition.json"), "utf8"));
  const target = join(root, "dist");
  const build = () =>
    installWebRelease(target, {
      base: webDataUrl(""),
      directory,
      webRevision: "web-commit",
      runId: "34",
    });
  const publishAtlas = async (changes = {}) => {
    const text =
      JSON.stringify({
        schema: "folio-atlas-v1",
        folioEditionSha256: deployment.folioEditionSha256,
        asOf: edition.asOf,
        generatedAt: edition.generatedAt,
        total: edition.counts.papers,
        cities: [{ name: "London", country: "United Kingdom", lat: 51.51, lon: -0.13 }],
        institutions: [{ name: "Example Hospital", city: 0 }],
        papers: [{ ...edition.papers[0], groups: [{ institution: 0, authors: ["Alex Smith"] }] }],
        ...changes,
      }) + "\n";
    await writeFile(file("atlas-index.json"), text);
    await writeFile(
      join(directory, "deployment.json"),
      JSON.stringify({ ...deployment, atlasSha256: sha(text) }),
    );
    return text;
  };
  return { build, edition, file, target, packed, directory, deployment, publishAtlas };
}

test("web build uses one precomputed release without either source archive", async (t) => {
  const { build, target, packed, edition, file } = await fixture(t);
  await build();
  const meta = JSON.parse(await readFile(join(target, "deployment.json"), "utf8"));
  assert.equal(meta.dataBaseUrl, "https://yazhouzhu19.github.io/imaging-folio-data/");
  assert.equal(meta.sourceRevision, "web-commit");
  assert.equal(meta.dataRevision, "data-commit");
  assert.equal(meta.dataRunId, "12");
  assert.equal(await readFile(join(target, "analysis-bootstrap-v2.json"), "utf8"), packed);
  const bucket = edition.papers[0].abstractFile;
  assert.deepEqual(await readFile(join(target, "data", bucket)), await readFile(file(bucket)));
  assert.deepEqual(await readFile(join(target, "folio-cache", bucket)), await readFile(file(bucket)));
  assert.equal(meta.atlasSha256, undefined);
  assert.deepEqual(
    await readFile(join(target, "atlas-data/index.json")),
    await readFile(new URL("../public/atlas-data/index.json", import.meta.url)),
  );
});

test("an atlas release supplies identical verified bytes to Pages, preview and the standalone fallback", async (t) => {
  const { build, publishAtlas, target, directory, file } = await fixture(t);
  const fallback = join(target, "bundled");
  await assert.rejects(copyAtlas(directory, fallback), /predates the Atlas/);
  const bytes = await publishAtlas();
  await build();
  const metadata = JSON.parse(await readFile(join(target, "deployment.json"), "utf8"));
  assert.equal(metadata.atlasSha256, sha(bytes));
  await copyAtlas(directory, fallback);
  for (const path of ["atlas-data/index.json", "data/atlas-index.json", "bundled/index.json"])
    assert.equal(await readFile(join(target, path), "utf8"), bytes);

  await writeFile(file("atlas-index.json"), bytes + " ");
  await assert.rejects(build, /Invalid data release file/);
  await assert.rejects(copyAtlas(directory, fallback), /Invalid release file/);
  assert.equal(await readFile(join(fallback, "index.json"), "utf8"), bytes);
});

test("an invalid or stale atlas cannot silently fall back even with a fresh file digest", async (t) => {
  const { build, publishAtlas, target, directory, file } = await fixture(t);
  for (const changes of [
    { schema: "unknown" },
    { folioEditionSha256: sha("another edition") },
    { asOf: "2026-12-01" },
    { generatedAt: "stale" },
    { total: 9 },
    { papers: [] },
  ]) {
    await publishAtlas(changes);
    await assert.rejects(build, /Atlas/);
    await assert.rejects(copyAtlas(directory, target), /Atlas/);
  }
  await publishAtlas();
  await writeFile(file("folio-edition.json"), "{}");
  await assert.rejects(copyAtlas(directory, target), /Invalid release file: folio-edition/);
  await assert.rejects(readFile(join(target, "deployment.json")), { code: "ENOENT" });
  await assert.rejects(readFile(join(target, "index.json")), { code: "ENOENT" });
});

test("web release reads only verified public files from the configured data directory", async (t) => {
  const { directory, target, publishAtlas } = await fixture(t);
  await publishAtlas();
  const origin = "https://example.org/editions/";
  const files: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.ok(url.href.startsWith(origin));
    const name = url.pathname.slice("/editions/".length);
    const bytes = await readFile(join(directory, name), "utf8");
    if (name !== "deployment.json") assert.equal(url.searchParams.get("v"), sha(bytes));
    files.push(name);
    return new Response(bytes);
  });
  await installWebRelease(target, { base: origin, webRevision: "frontend", runId: "1" });
  assert.equal(files[0], "deployment.json");
  assert.equal(files.length, 10);
  assert.ok(files.includes("data/atlas-index.json"));
  assert.ok(files.every((name) => !name.includes("public-papers") && !name.includes("signals-v2")));
});

test("web build blocks mixed-generation analysis and corrupt fallback files", async (t) => {
  const { build, directory, deployment, file, edition, target } = await fixture(t);
  const pointer = join(directory, "deployment.json");
  await writeFile(pointer, JSON.stringify({ ...deployment, analysisContentSha256: sha("other") }));
  await assert.rejects(build);
  await writeFile(pointer, JSON.stringify(deployment));
  await writeFile(file(edition.papers[0].abstractFile), "{}");
  await assert.rejects(build, /Invalid data release file/);
  await assert.rejects(readFile(join(target, "deployment.json")), { code: "ENOENT" });
});

test("web build rejects unexpected paths even with a matching edition hash", async (t) => {
  const { build, deployment, directory, edition, file } = await fixture(t);
  edition.abstracts["../other.json"] = sha("{}");
  const body = JSON.stringify(edition);
  await writeFile(file("folio-edition.json"), body);
  await writeFile(
    join(directory, "deployment.json"),
    JSON.stringify({ ...deployment, folioEditionSha256: sha(body) }),
  );
  await assert.rejects(build, /Invalid Folio abstract filename/);
});

test("public configuration refuses credentials, remote HTTP and URL query strings", () => {
  assert.equal(webDataUrl("http://127.0.0.1:3000/test"), "http://127.0.0.1:3000/test/");
  for (const url of ["http://example.org", "https://user@example.org", "https://example.org/?token=test"])
    assert.throws(() => webDataUrl(url));
});

test("only a local preview may omit the legacy compatibility tree", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "legacy-check-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  assert.equal(await verifyLegacyData(join(folder, "absent"), false), false);
  await assert.rejects(verifyLegacyData(join(folder, "absent"), true), { code: "ENOENT" });
  await assert.rejects(verifyLegacyData(folder, true), /Incomplete or modified/);
});

test("web release mirrors the exact integrity report and rejects drift", async (t) => {
  const { build, target, file, deployment, directory } = await fixture(t);
  const body = JSON.stringify({
    schemaVersion: 1,
    checked: date.slice(0, 10),
    collectedAt: date,
    threshold: 80,
    counts: {
      paper: { before: 1, scanned: 1, retained: 1, removed: 0, review: 0 },
      github: { before: 0, scanned: 0, retained: 0, removed: 0, review: 0 },
    },
    checks: [],
    records: [],
  });
  const pin = (text: string) =>
    writeFile(
      join(directory, "deployment.json"),
      JSON.stringify({ ...deployment, integrityReportSha256: sha(text) }),
    );
  await pin(body);
  await writeFile(file("integrity-report.json"), body);
  await build();
  assert.equal(await readFile(join(target, "integrity/report.json"), "utf8"), body);
  assert.equal(
    JSON.parse(await readFile(join(target, "deployment.json"), "utf8")).integrityReportSha256,
    sha(body),
  );
  const evidence = JSON.stringify([
    ["group/test", date, "unavailable", null, null, null, null, null, "review"],
  ]);
  const direct = JSON.stringify({
    ...JSON.parse(body),
    repositoryAudit: { total: 1, bytes: Buffer.byteLength(evidence), sha256: sha(evidence) },
  });
  await pin(direct);
  await writeFile(file("integrity-report.json"), direct);
  await writeFile(file("repository-audit.json"), evidence);
  await build();
  assert.equal(await readFile(join(target, "integrity/repositories.json"), "utf8"), evidence);
  await writeFile(file("repository-audit.json"), "[]");
  await assert.rejects(build, /Invalid data release file: data\/repository-audit/);
  const stale = body.replace('"retained":1', '"retained":2');
  await pin(stale);
  await writeFile(file("integrity-report.json"), stale);
  await assert.rejects(build, /Integrity report paper count mismatch/);
  for (const [text, error] of [
    [body.replace('"review":0', '"review":1'), /decision count mismatch/],
    [
      body.replace('"checks":[]', '"checks":[{"total":1,"checked":1,"missing":1,"failed":0,"pending":0}]'),
      /Invalid integrity coverage/,
    ],
    [body.replace(date, "2026-11-30T00:00:00.000Z"), /Integrity report collection mismatch/],
  ] as const) {
    await pin(text);
    await writeFile(file("integrity-report.json"), text);
    await assert.rejects(build, error);
  }
  await writeFile(file("integrity-report.json"), '{"schemaVersion":1}');
  await assert.rejects(build, /Invalid data release file: data\/integrity-report/);
  await pin('{"schemaVersion":1}');
  await assert.rejects(build, /Invalid integrity report/);
});

test("implementation evidence is mirrored only when linked to the exact integrity report", async (t) => {
  const { build, target, file, deployment, directory } = await fixture(t);
  const row = [
    "group/model",
    date,
    "implementation",
    "a".repeat(40),
    "b".repeat(40),
    true,
    5,
    1,
    1,
    1,
    "src/model.py",
    "c".repeat(40),
    "Source reviewed",
    null,
    "retained",
    "d".repeat(40),
  ];
  const old = JSON.stringify([
    ["group/model", date, "indeterminate", "a".repeat(40), "b".repeat(40), 5, 0, null, "retained"],
  ]);
  const current = JSON.stringify([row]) + "\n";
  const manifest = (raw: string) => ({ total: 1, sha256: sha(raw), bytes: Buffer.byteLength(raw) });
  const publish = async (raw: string, changes = {}) => {
    const body = JSON.stringify({
      schemaVersion: 1,
      checked: date.slice(0, 10),
      collectedAt: date,
      threshold: 80,
      counts: {
        paper: { before: 1, scanned: 1, retained: 1, removed: 0, review: 0 },
        github: { before: 1, scanned: 1, retained: 1, removed: 0, review: 0 },
      },
      checks: [],
      records: [],
      repositoryAudit: manifest(old),
      implementationAudit: { ...manifest(raw), ...changes },
    });
    await writeFile(file("repository-audit.json"), old);
    await writeFile(file("implementation-audit.json"), raw);
    await writeFile(file("integrity-report.json"), body);
    await writeFile(
      join(directory, "deployment.json"),
      JSON.stringify({ ...deployment, integrityReportSha256: sha(body) }),
    );
  };
  await publish(current);
  await build();
  const saved = join(target, "integrity/implementations.json");
  assert.equal(await readFile(saved, "utf8"), current);
  assert.equal(await readFile(join(target, "integrity/repositories.json"), "utf8"), old);
  await writeFile(file("implementation-audit.json"), current.replace("reviewed", "tampered"));
  await assert.rejects(build, /Invalid data release file: data\/implementation-audit/);
  await publish(current, { total: 2 });
  await assert.rejects(build, /Invalid implementationAudit companion/);
  await publish(current, { bytes: 1 });
  await assert.rejects(build, /Invalid implementationAudit companion/);
  for (const index of [3, 4, 11, 15]) {
    const broken = [...row];
    broken[index] = "invalid";
    await publish(JSON.stringify([broken]));
    await assert.rejects(build, /Invalid implementationAudit companion/);
  }
  await publish(JSON.stringify([row.slice(0, -1)]));
  await assert.rejects(build, /Invalid implementationAudit companion/);
  assert.equal(await readFile(saved, "utf8"), current);
  const verification = {
    total: 1,
    removed: 0,
    large: 1,
    executed: 1,
    attempted: 0,
    "syntax-only": 0,
    "not-run": 0,
  };
  const extra = {
    large: true,
    previous: "partial",
    run: "executed",
    links: [],
    runtime: {
      revision: "a".repeat(40),
      oid: "d".repeat(40),
      sha256: "1".repeat(64),
      language: "Python",
      path: "metric.py",
    },
  };
  const extended = JSON.stringify([[...row, extra]]);
  await publish(extended, { verification });
  await build();
  assert.equal(await readFile(saved, "utf8"), extended);
  await publish(extended, { verification: { ...verification, executed: 0 } });
  await assert.rejects(build, /Verification summary mismatch/);
  await publish(JSON.stringify([[...row, { ...extra, runtime: null }]]), { verification });
  await assert.rejects(build, /Invalid implementationAudit companion/);
  for (const revision of [null, "e".repeat(64)]) {
    const valid = JSON.stringify([[...row.slice(0, -1), revision]]);
    await publish(valid);
    await build();
    assert.equal(await readFile(saved, "utf8"), valid);
  }
});
