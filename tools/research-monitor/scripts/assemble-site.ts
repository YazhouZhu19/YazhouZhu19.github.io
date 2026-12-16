import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { checkPublicationSize } from "./publication-retention";
import { verifyLegacyData } from "./legacy-web-data";

// Only public site roots; source archives and build dependencies never enter Pages.
const root = resolve("../..");
const target = resolve(".site-publication");
const legacy = join(root, "research-monitor/data");
const includeLegacy = await verifyLegacyData(
  legacy,
  process.env.MONITOR_REQUIRE_LEGACY === "1" ||
    process.env.GITHUB_WORKFLOW === "Research monitor web publication",
);
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
for (const name of [".nojekyll", "index.html", "stylesheet.css", "images", "data", "clinician-in-the-loop"])
  await cp(join(root, name), join(target, name), { recursive: true });
// Existing data URLs remain an unchanged, dated transition snapshot.
const monitor = join(target, "research-monitor");
await mkdir(monitor, { recursive: true });
if (includeLegacy) await cp(legacy, join(monitor, "data"), { recursive: true });
for (const item of await readdir("dist"))
  if (item !== "data" && item !== ".vite")
    await cp(join("dist", item), join(monitor, item), { recursive: true });
const deployment = JSON.parse(await readFile(join(monitor, "deployment.json"), "utf8"));
// Offline regression builds serve their fallback catalogs from dist/data.
if (deployment.role !== "web") {
  for (const name of await readdir("dist/data"))
    if (name.startsWith("folio-") && name !== "folio-edition.json")
      await cp(join("dist/data", name), join(monitor, "folio-cache", name), { recursive: true });
}
deployment.dataBaseUrl ??= process.env.VITE_MONITOR_DATA_BASE_URL;
deployment.role = "web";
deployment.legacyDataStatus = includeLegacy
  ? "Frozen transition snapshot; current data is published separately"
  : "Local web preview without the frozen transition snapshot";
await writeFile(join(monitor, "deployment.json"), JSON.stringify(deployment, null, 2) + "\n");
console.log(await checkPublicationSize(target, 950_000_000));
