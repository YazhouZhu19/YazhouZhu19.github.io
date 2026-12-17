import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

// A local, single-file preview. Escape HTML terminators in publication data.
const output = resolve(process.argv[2] || ".test-build/Research-Atlas.html");
const { outputFiles } = await build({
  entryPoints: ["atlas/main.tsx"],
  bundle: true,
  write: false,
  outdir: ".test-build",
  format: "iife",
  target: "es2022",
  jsx: "automatic",
  minify: true,
  define: {
    "import.meta.env.VITE_MONITOR_DATA_BASE_URL": '""',
    "import.meta.env.DEV": "false",
    "process.env.NODE_ENV": '"production"',
    "import.meta.env.BASE_URL": '"/research-monitor/"',
  },
});
const resource = (ext: string) => outputFiles.find((f) => f.path.endsWith(ext))!.text;
const embedded = async (id: string, path: string) => {
  const data = await readFile("public/" + path, "utf8");
  return '<script type="application/json" id="' + id + '">' + data.replaceAll("<", "\\u003c") + "</script>";
};
const html = await readFile("atlas/index.html", "utf8");
const licenses = await readFile("public/atlas-map/licenses.txt", "utf8");
const body = [
  await embedded("edition", "atlas-data/index.json"),
  await embedded("world", "atlas-map/world.json"),
  '<script type="text/plain" id="notices">' + licenses.replaceAll("<", "&lt;") + "</script>",
  "<script>" + resource(".js").replace(/<\/script/gi, "<\\/script") + "</script>",
].join("\n");
const standalone = html
  .replace(/<link rel="icon".*?>/, () => "<style>" + resource(".css") + "</style>")
  .replace(/<script type="module"[^>]+><\/script>/, () => body);
if (!standalone.includes('id="world"') || !standalone.includes("<style>"))
  throw new Error("Atlas template changed");
await mkdir(dirname(output), { recursive: true });
await writeFile(output, standalone);
console.log(output, Buffer.byteLength(standalone), "bytes");
