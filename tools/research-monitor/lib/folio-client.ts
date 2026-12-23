import type { FolioDirection, FolioNews, FolioPaper, FolioRepo } from "./folio-adapter";
import type { PeriodCounts } from "./analysis-comparison";

type PaperCard = Omit<FolioPaper, "abstract"> & { abstractFile: string };
type Catalog = {
  papers: PaperCard[];
  repos: Omit<FolioRepo, "id" | "relevance" | "archived">[];
  news: FolioNews[];
};
type Edition = Catalog & {
  publicationIndex?: unknown;
  integrityVersion?: number;
  integrityReportSha256?: string;
  asOf: string;
  windowStart: string;
  generatedAt: string;
  directions: FolioDirection[];
  compare: PeriodCounts;
  totals: PeriodCounts["recent"];
  archive: { papers: number; signals: number; collectedAt: string; signalsGeneratedAt: string };
  counts: Record<keyof Catalog, number>;
  hashes: Record<keyof Catalog, string>;
  abstracts: Record<string, string>;
};
const names = { papers: "folio-papers.json", repos: "folio-github.json", news: "folio-news.json" };
const web = import.meta.env?.BASE_URL || "/research-monitor/";
const data =
  import.meta.env?.VITE_MONITOR_DATA_BASE_URL || (import.meta.env?.DEV ? web + ".test-build/folio/" : web);

export async function verifiedJson<T>(url: string, digest?: string, retry = true): Promise<T> {
  if (digest !== undefined && !/^[a-f0-9]{64}$/.test(digest)) throw new Error("Invalid edition reference");
  const response = await fetch(url + (digest ? "?v=" + digest : ""), {
    cache: digest ? (retry ? "default" : "reload") : "no-cache",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("Publication unavailable");
  const bytes = await response.arrayBuffer();
  if (digest) {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (Array.from(hash, (x) => x.toString(16).padStart(2, "0")).join("") !== digest) {
      // A Pages edge can temporarily serve the preceding generation for a new URL.
      if (retry) return verifiedJson<T>(url, digest, false);
      throw new Error("Publication changed during download");
    }
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function createEdition(edition: Edition, base: string, digest: string, fallback = false) {
  const cache = new Map<string, Promise<unknown>>();
  function read<T>(path: string, digest: string): Promise<T> {
    if (!digest) throw new Error("Missing edition digest");
    if (!cache.has(path))
      cache.set(
        path,
        verifiedJson<T>(base + path, digest).catch((error) => {
          cache.delete(path);
          throw error;
        }),
      );
    return cache.get(path) as Promise<T>;
  }
  return {
    edition,
    digest,
    fallback,
    reportUrl: fallback ? web + "integrity/report.json" : base + "integrity-report.json",
    // Keep this independent of the mutable preview rows used by the UI.
    // Republishing identical data only changes generatedAt.
    identity: JSON.stringify({ ...edition, generatedAt: undefined }),
    async catalog<K extends keyof Catalog>(kind: K) {
      const rows = await read<Catalog[K]>(names[kind], edition.hashes[kind]);
      if (!Array.isArray(rows) || rows.length !== edition.counts[kind])
        throw new Error("Incomplete publication");
      return rows;
    },
    async abstract(paper: PaperCard) {
      if (!paper.abstractFile) return "";
      if (!/^folio-abstracts\/[\da-f]+\.json$/.test(paper.abstractFile))
        throw new Error("Unknown abstract group");
      const records = await read<Record<string, string>>(
        paper.abstractFile,
        edition.abstracts[paper.abstractFile],
      );
      return records[paper.id] || "";
    },
  };
}

type Client = ReturnType<typeof createEdition>;

// A deployment points to one verified edition. Poll only this small pointer,
// and bind every lazy request to the hashes in that same edition.
async function publication(root: string, fallback: boolean, previous?: Client) {
  const { folioEditionSha256: digest } = await verifiedJson<{ folioEditionSha256: string }>(
    root + "deployment.json?folio=" + Date.now(),
  );
  if (!digest) throw new Error("Missing edition digest");
  if (previous?.digest === digest && !previous.fallback) return previous;
  const edition = await verifiedJson<Edition>(
    root + (fallback ? "" : "data/") + "folio-edition.json",
    digest,
  );
  if (!edition.hashes || !edition.archive || !edition.asOf || !edition.directions?.length)
    throw new Error("Missing edition");
  return createEdition(edition, root + (fallback ? "folio-cache/" : "data/"), digest, fallback);
}

export async function loadEdition(previous?: Client) {
  try {
    return await publication(data, false, previous);
  } catch (error) {
    // The web edition is only an initial fallback. Never downgrade an open
    // tab to the older copy if the independent service goes offline.
    if (previous || data === web) throw error;
    return publication(web, true);
  }
}
export function editionChanged(current: Client, next: Client) {
  const a = current.edition,
    b = next.edition;
  if (
    b.asOf < a.asOf ||
    b.archive.collectedAt < a.archive.collectedAt ||
    b.archive.signalsGeneratedAt < a.archive.signalsGeneratedAt
  )
    return false;
  return current.fallback || (b.generatedAt >= a.generatedAt && current.identity !== next.identity);
}
export async function loadFolio() {
  const [client, review, prior] = await Promise.all([
    loadEdition(),
    verifiedJson<unknown[]>(web + "folio/review-2026-12-16.json"),
    verifiedJson<unknown[]>(web + "folio/history-2026-11-17.json"),
  ]);
  return { client, review, prior };
}
