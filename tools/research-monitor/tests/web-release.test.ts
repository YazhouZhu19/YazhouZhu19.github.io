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
  return { build, edition, file, target, packed, directory, deployment };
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
});

test("web release reads only verified public files from the configured data directory", async (t) => {
  const { directory, target } = await fixture(t);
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
  assert.equal(files.length, 9);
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
