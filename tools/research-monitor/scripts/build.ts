import { readFile } from "node:fs/promises";
import { build } from "vite";
import { runBudget } from "./measure-budget";
import { webDataUrl } from "./web-config";
import { installWebRelease } from "./web-release";

const args = process.argv.slice(2);
if (args.length > 1 || (args[0] && args[0] !== "--full"))
  throw new Error("Expected npm run build, build:web or build:full");
const webOnly = args[0] !== "--full";
await build({ mode: webOnly ? "production" : "offline" });
// Guard both locale entry points and every lazy chunk, including the advanced workspace.
for (const path of ["index.html", "en/index.html", "bundle-report.json"]) {
  const output = await readFile("dist/" + path, "utf8");
  if (
    /imaging-folio-analysis\.|Sign in for GPT|@mlc-ai|ai-(?:worker|research-panel|client|models|evidence)\./i.test(
      output,
    )
  )
    throw new Error("Unexpected inference entry point in " + path);
}
if (webOnly) {
  await installWebRelease("dist", {
    base: webDataUrl(),
    directory: process.env.MONITOR_WEB_DATA_DIR,
    webRevision: process.env.MONITOR_SOURCE_REVISION ?? "local",
    runId: process.env.GITHUB_RUN_ID ?? "local",
  });
} else await import("./copy-data");
await runBudget(webOnly);
