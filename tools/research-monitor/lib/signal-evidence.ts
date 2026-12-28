import type { ResearchSignal } from "./research-signals";
import type { Paper } from "./types";

export type SignalAssociation = { signal: ResearchSignal; paperIds: string[]; basis: string[] };
const clean = (value: string) => value.replace(/[.,;:!?\])}>。；，]+$/g, "");

/** Exact identifiers and explicit links only; names, topics and owners never identify a PI. */
export function explicitEvidenceKeys(values: (string | null | undefined)[]): string[] {
  const keys = new Set<string>();
  for (const input of values) {
    if (!input) continue;
    const value = input.replace(/&amp;/g, "&");
    for (const match of value.matchAll(/\b10\.\d{4,9}\/[^\s<>"'\[\]]+/gi))
      keys.add(`doi:${clean(match[0]).toLowerCase()}`);
    const native = value
      .trim()
      .replace(/^arxiv:/i, "")
      .replace(/v\d+$/i, "");
    if (/^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})$/i.test(native)) keys.add(`arxiv:${native.toLowerCase()}`);
    for (const match of value.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
      try {
        const url = new URL(clean(match[0]));
        if (url.username || url.password || !["http:", "https:"].includes(url.protocol)) continue;
        const host = url.hostname.toLowerCase().replace(/^www\./, "");
        let path = decodeURIComponent(url.pathname).replace(/\/+$/, "");
        if (["doi.org", "dx.doi.org"].includes(host) && /^\/10\.\d{4,9}\//i.test(path))
          keys.add(`doi:${clean(path.slice(1)).toLowerCase()}`);
        if (host === "arxiv.org") {
          const id = path
            .replace(/^\/(?:abs|pdf)\//, "")
            .replace(/\.pdf$/i, "")
            .replace(/v\d+$/i, "");
          if (/^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})$/i.test(id)) keys.add(`arxiv:${id.toLowerCase()}`);
        }
        if (host === "github.com") {
          const parts = path.split("/").filter(Boolean);
          if (
            parts.length >= 2 &&
            !["topics", "search", "orgs", "users", "settings", "features", "collections"].includes(
              parts[0].toLowerCase(),
            )
          ) {
            path = `/${parts[0]}/${parts[1].replace(/\.git$/i, "")}`.toLowerCase();
            keys.add(`url:github.com${path}`);
          }
        } else if (path && path !== "/") {
          // Keep query strings for publisher record identities; discard tracking-only parameters.
          for (const name of [...url.searchParams.keys()])
            if (/^(?:utm_|gclid$|fbclid$)/i.test(name)) url.searchParams.delete(name);
          url.searchParams.sort();
          keys.add(`url:${host}${path}${url.search}`);
        }
      } catch {
        /* An invalid URL cannot form an identity link. */
      }
    }
  }
  return [...keys].sort();
}

export function findRelatedSignals(papers: Paper[], signals: ResearchSignal[]): SignalAssociation[] {
  const byKey = new Map<string, Set<string>>();
  for (const paper of papers)
    for (const key of explicitEvidenceKeys([
      paper.url,
      paper.doi,
      paper.relatedDoi,
      paper.arxivId,
      /^arxiv:/i.test(paper.id) ? paper.id : "",
      paper.abstract,
      paper.originalAbstract,
    ])) {
      const ids = byKey.get(key) ?? new Set<string>();
      ids.add(paper.id);
      byKey.set(key, ids);
    }
  return signals.flatMap((signal) => {
    const keys = explicitEvidenceKeys([
      signal.url,
      ...signal.relatedUrls,
      signal.kind === "news" ? signal.originalUrl : null,
    ]);
    const basis = keys.filter((key) => byKey.has(key));
    const paperIds = [...new Set(basis.flatMap((key) => [...byKey.get(key)!]))].sort();
    return paperIds.length ? [{ signal, paperIds, basis }] : [];
  });
}
