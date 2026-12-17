import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { bundleReport } from "./scripts/bundle-report";
import { analysisPreload } from "./scripts/analysis-preload";
import { webDataUrl } from "./scripts/web-config";

export default defineConfig(({ mode }) => {
  // Only fixture and explicit full-archive regression builds use local datasets.
  process.env.VITE_MONITOR_DATA_BASE_URL = mode === "fixtures" || mode === "offline" ? "" : webDataUrl();
  return {
    base: "/research-monitor/",
    plugins: [react(), analysisPreload(), bundleReport()],
    resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
    server: { fs: { strict: true } },
    build: {
      manifest: true,
      rolldownOptions: {
        input: { zh: "index.html", en: "en/index.html", atlas: "atlas/index.html" },
        output: {
          codeSplitting: {
            groups: [
              {
                name: "vendor-react",
                test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
  };
});
