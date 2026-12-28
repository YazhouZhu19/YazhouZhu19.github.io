import { beijingDay } from "../../lib/dashboard";
import { publicationDay } from "../../lib/foresight";
import {
  evidenceFingerprint,
  prepareAiEvidence,
  collectAiPaperEvidence,
  paperRevisionAfterEnd,
  selectAiEvidence,
  type AiEvidence,
  type AiEvidenceItem,
  type AiSourceCoverage,
  type AiSourceKind,
  type AiSpec,
} from "./evidence-fixtures";
import { signalDate, type ResearchSignal } from "../../lib/research-signals";
import type { Paper } from "../../lib/types";

import { findRelatedSignals, type SignalAssociation } from "../../lib/signal-evidence";

const kinds: AiSourceKind[] = ["paper", "github", "news"];
function signalItem(signal: ResearchSignal, association?: SignalAssociation): AiEvidenceItem {
  return {
    id: `signal:${signal.kind}:${signal.id}`,
    title: signal.title,
    abstract: signal.summary,
    authors: [],
    affiliations: [],
    doi: null,
    source: signal.publisher,
    sources: [signal.publisher],
    status: "unknown",
    publishedAt: signalDate(signal) ?? "",
    updatedAt: signal.updatedAt,
    firstSeenAt: signal.firstSeenAt,
    venue: null,
    url: signal.url,
    tasks: [],
    modalities: [],
    organs: [],
    methods: [],
    humanSignals: [],
    evidence: [],
    tracks: [],
    reviewStatus: "unreviewed",
    provenance: [],
    signal,
    relatedPaperIds: association?.paperIds ?? [],
    associationBasis: association?.basis ?? [],
  };
}

export function prepareCombinedAiEvidence(
  papers: Paper[],
  signals: ResearchSignal[],
  spec: AiSpec,
  sources: AiSourceKind[],
  limit = 48,
  now = new Date(),
): AiEvidence {
  const selected = new Set(sources);
  if (sources.length === 1 && sources[0] === "paper") return prepareAiEvidence(papers, spec, limit, now);
  const { works, ...base } = collectAiPaperEvidence(selected.has("paper") ? papers : [], spec, limit, now);
  const today = beijingDay(now),
    to = base.spec.to;
  const historicalPapers = papers.filter((paper) => {
    const day = publicationDay(paper.publishedAt);
    return day && day <= to && !paperRevisionAfterEnd(paper, to);
  });
  const associations = new Map(
    findRelatedSignals(historicalPapers, signals).map((item) => [item.signal.id, item]),
  );
  let excludedUnobserved = 0,
    excludedInvalid = base.excludedInvalid,
    excludedFuture = base.excludedFuture,
    signalRecords = 0;
  const eligible: Record<"github" | "news", AiEvidenceItem[]> = { github: [], news: [] };
  const seen = new Set<string>();
  for (const signal of [...signals].sort(
    (a, b) => b.observedAt.localeCompare(a.observedAt) || a.id.localeCompare(b.id),
  )) {
    if (!selected.has(signal.kind)) continue;
    // Candidates and older unassessed snapshots remain browsing leads. Only
    // explicitly direct matches enter evidence, consistent with the library UI.
    if (signal.relevance?.level !== "direct") continue;
    if (spec.mode === "team" && !associations.has(signal.id)) continue;
    const day = publicationDay(signalDate(signal) ?? "");
    if (!day) {
      excludedInvalid++;
      continue;
    }
    if (day > today) {
      excludedFuture++;
      continue;
    }
    if (day < spec.from || day > to) continue;
    const observedDay = beijingDay(new Date(signal.observedAt));
    // Mutable repository metadata and search snippets cannot be backdated to an earlier window.
    if (!observedDay || observedDay > to) {
      excludedUnobserved++;
      continue;
    }
    signalRecords++;
    let canonical = signal.kind === "news" ? signal.originalUrl || signal.url : signal.url;
    try {
      const url = new URL(canonical);
      url.hash = "";
      canonical = url.href.replace(/\/$/, "");
    } catch {
      /* Schema validation normally prevents this. */
    }
    const key = `${signal.kind}:${canonical}`;
    if (seen.has(key)) continue;
    seen.add(key);
    eligible[signal.kind].push(signalItem(signal, associations.get(signal.id)));
  }
  const { selected: sampled, retrieval } = selectAiEvidence(
    [
      ...works,
      ...[...eligible.github, ...eligible.news].map((paper) => ({
        paper,
        day: paper.publishedAt.slice(0, 10),
      })),
    ],
    spec,
    limit,
  );
  const items = sampled.map(({ paper }) => paper);
  const sourceCoverage: AiSourceCoverage = {
    paper: { eligible: base.totalWorks, supplied: 0 },
    github: { eligible: eligible.github.length, supplied: 0 },
    news: { eligible: eligible.news.length, supplied: 0 },
  };
  for (const item of items) sourceCoverage[item.signal?.kind ?? "paper"].supplied++;
  const totalWorks = base.totalWorks + eligible.github.length + eligible.news.length;
  const totalRecords = base.totalRecords + signalRecords;
  return {
    ...base,
    ...(retrieval ? { retrieval } : {}),
    papers: items,
    sourceCoverage,
    excludedUnobserved,
    excludedInvalid,
    excludedFuture,
    totalWorks,
    totalRecords,
    duplicatesRemoved: totalRecords - totalWorks,
    sampled: items.length < totalWorks,
    key: `ai-combined:${evidenceFingerprint(JSON.stringify({ base, retrieval, sources: [...selected].sort(), items, sourceCoverage, excludedUnobserved, totalRecords }))}`,
  };
}
