import { createRoot } from "react-dom/client";
import { BookOpen } from "lucide-react";
import { App, folio } from "./App";
import { prepare, type Atlas, type Index } from "./model";
import type { World } from "./cartography";
import { latest, validate, type Publication, type Sync } from "./sync";

async function load<T>(id: string, path: string): Promise<T> {
  const embedded = document.getElementById(id);
  if (embedded) return JSON.parse(embedded.textContent!);
  const res = await fetch(import.meta.env.BASE_URL + path);
  if (!res.ok) throw new Error("Atlas resource unavailable");
  return res.json();
}
const root = createRoot(document.getElementById("atlas")!);
const offline = !!document.getElementById("edition");
const base = import.meta.env.VITE_MONITOR_DATA_BASE_URL || import.meta.env.BASE_URL;
async function start() {
  let world: World | undefined,
    status: Sync["status"] = "Checking";
  // The basemap and the independently verified edition can load in parallel.
  const terrain = load<World>("world", "atlas-map/world.json").then((value) => {
    world = value;
    show(status);
  });
  let current: Publication | undefined,
    index: Index | undefined,
    busy = false;
  function show(next: Sync["status"]) {
    status = next;
    if (world && index)
      root.render(
        <App key={current!.digest ?? "embedded"} index={index} world={world} sync={{ status, refresh }} />,
      );
  }
  function install(next: Publication) {
    if (current !== next) {
      index = prepare(next.data);
      current = next;
    }
    show(offline ? "Offline" : next.digest ? "Synced" : "Snapshot");
  }
  let fallback: Promise<void> | undefined;
  function snapshot() {
    return (fallback ??= load<Atlas>("edition", "atlas-data/index.json").then((data) => {
      if (!current) install({ data: validate(data) });
    }));
  }
  async function refresh() {
    if (offline || busy || document.hidden) return;
    busy = true;
    show("Checking");
    // Slow independent publication hosts must not block opening the local copy.
    const timer = current
      ? undefined
      : window.setTimeout(() => {
          void snapshot().catch(() => {});
        }, 3500);
    try {
      const next = await latest(base, current);
      if (
        current &&
        (next.data.asOf < current.data.asOf ||
          Date.parse(next.data.generatedAt) < Date.parse(current.data.generatedAt))
      )
        throw new Error("Older publication");
      install(next);
    } catch {
      if (!current) await snapshot();
      else show(current.digest ? "Retry" : "Snapshot");
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }
  await Promise.all([terrain, offline || document.hidden ? snapshot() : refresh()]);
  if (offline) return;
  window.setInterval(refresh, 300000);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("focus", refresh);
  window.addEventListener("online", refresh);
}
start().catch((error) => {
  console.error(error);
  root.render(
    <div className="loading" role="alert">
      <p>The research map could not load.</p>
      <button onClick={() => location.reload()}>Try again</button>
      <a href={folio}>
        <BookOpen /> Return to Imaging Folio
      </a>
    </div>,
  );
});
