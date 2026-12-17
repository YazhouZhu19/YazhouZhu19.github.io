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
  const world = await load<World>("world", "atlas-map/world.json");
  let current: Publication | undefined,
    index: Index | undefined,
    busy = false;
  function show(status: Sync["status"]) {
    if (index)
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
  async function snapshot() {
    const data = validate(await load<Atlas>("edition", "atlas-data/index.json"));
    if (!current) install({ data });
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
  if (offline) return snapshot();
  if (document.hidden) await snapshot();
  else await refresh();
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
