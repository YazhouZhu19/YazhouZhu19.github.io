import { build } from "vite";
import { runBudget } from "./measure-budget";
import { webDataUrl } from "./web-config";
import { installWebRelease } from "./web-release";

const args = process.argv.slice(2);
if (args.length > 1 || (args[0] && args[0] !== "--full"))
  throw new Error("Expected npm run build, build:web or build:full");
const webOnly = args[0] !== "--full";
await build({ mode: webOnly ? "production" : "offline" });
if (webOnly) {
  await installWebRelease("dist", {
    base: webDataUrl(),
    directory: process.env.MONITOR_WEB_DATA_DIR,
    webRevision: process.env.MONITOR_SOURCE_REVISION ?? "local",
    runId: process.env.GITHUB_RUN_ID ?? "local",
  });
} else await import("./copy-data");
await runBudget(webOnly);
