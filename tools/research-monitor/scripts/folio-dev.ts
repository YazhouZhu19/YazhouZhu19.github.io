import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createAnalysisSnapshot } from "./analysis-snapshot";
import { readSnapshotFile } from "./snapshot-files";
import { readSignalArchiveFile } from "./signal-archive";
import { writeFolioEdition } from "./folio-edition";

// Vite development serves the same projections as Pages, built from local
// archives without changing a source manifest or publishing anything.
if (!process.env.VITE_MONITOR_DATA_BASE_URL) {
  const paperFile = "data/papers.json",
    signalFile = "data/research-signals.json";
  const digest = async (path: string) =>
    createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
  const papers = await readSnapshotFile(paperFile);
  const signals = await readSignalArchiveFile(signalFile);
  const snapshot = createAnalysisSnapshot({
    papers,
    signals,
    paperManifestSha256: await digest(paperFile),
    signalsManifestSha256: await digest(signalFile),
    generatedAt: new Date().toISOString(),
  });
  const folioEditionSha256 = await writeFolioEdition(
    ".test-build/folio",
    snapshot,
    papers.papers,
    signals.records,
  );
  await writeFile(".test-build/folio/deployment.json", JSON.stringify({ folioEditionSha256 }));
}
