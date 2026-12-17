import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const atlasLimit = 8 * 1024 ** 2;
type Edition = { asOf: string; generatedAt: string; counts: { papers: number } };

// Both the web build and the standalone preview consume the data service's
// exact bytes. A matching checksum alone cannot exclude a mixed generation.
export function verifyAtlas(bytes: Buffer, edition: Edition, editionDigest: string) {
  assert.ok(bytes.length <= atlasLimit, "Atlas exceeds the file limit");
  const atlas = JSON.parse(bytes.toString("utf8"));
  assert.equal(atlas.schema, "folio-atlas-v1", "Unsupported Atlas schema");
  assert.equal(atlas.folioEditionSha256, editionDigest, "Atlas edition checksum mismatch");
  assert.equal(atlas.asOf, edition.asOf, "Atlas date mismatch");
  assert.equal(atlas.generatedAt, edition.generatedAt, "Atlas generation mismatch");
  assert.equal(atlas.total, edition.counts.papers, "Atlas total mismatch");
  for (const rows of [atlas.cities, atlas.institutions, atlas.papers])
    assert.ok(Array.isArray(rows) && rows.length, "Empty or invalid Atlas collection");
  assert.ok(atlas.papers.length <= atlas.total, "Atlas has too many mapped papers");
}

export async function copyAtlas(directory: string, output = "public/atlas-data") {
  async function checked(name: string, digest: string) {
    const bytes = await readFile(join(directory, "data", name));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), digest, "Invalid release file: " + name);
    return bytes;
  }
  const deployment = JSON.parse(await readFile(join(directory, "deployment.json"), "utf8"));
  assert.ok(deployment.schemaVersion === 2 && deployment.role !== "web", "Expected a data publication");
  assert.ok(deployment.atlasSha256, "This release predates the Atlas. The bundled index is unchanged.");
  const editionBytes = await checked("folio-edition.json", deployment.folioEditionSha256);
  const bytes = await checked("atlas-index.json", deployment.atlasSha256);
  verifyAtlas(bytes, JSON.parse(editionBytes.toString("utf8")), deployment.folioEditionSha256);

  await mkdir(output, { recursive: true });
  const temporary = join(output, "index.json." + process.pid + ".tmp");
  await writeFile(temporary, bytes);
  await rename(temporary, join(output, "index.json"));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error("Usage: npm run atlas:build -- <data-release-directory>");
  await copyAtlas(process.argv[2]);
  console.log("Verified and copied the data release to public/atlas-data/index.json");
}
