import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { readSnapshotFile } from "../snapshot-files";
import {
  analyzeResearch,
  ANALYSIS_TAXONOMY as T,
  extractPaperEvidence,
  isMaintainedRepository,
} from "../../lib/integrated-analysis";
import { groupWorks } from "../../lib/paper-works";
import { paperScope } from "../../lib/paper-scope";
import { readSignalArchiveFile } from "../signal-archive";
import type { Paper } from "../../lib/types";

// Share paper-level evidence rules, then audit corpus and niche aggregation independently.
const protocol = JSON.parse(await readFile("eval/analysis-benchmark/protocol.json", "utf8"));
const asOf: string = protocol.asOf;
const snapshot = await readSnapshotFile("data/papers.json");
const source = await readSignalArchiveFile("data/research-signals.json");
const rawPapers = snapshot.papers as Paper[];
const valid = (v: string | null | undefined): v is string =>
  Boolean(
    v &&
      /^\d{4}-\d{2}-\d{2}/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(`${v.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) === v.slice(0, 10) &&
      v.slice(0, 10) <= asOf,
  );
const urlKey = (v: string) => {
  try {
    const u = new URL(v);
    if (!/^https?:$/.test(u.protocol)) return "";
    u.hash = "";
    for (const k of [...u.searchParams.keys()])
      if (/^utm_|^(fbclid|gclid)$/.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`;
  } catch {
    return "";
  }
};
const repoKey = (v: string) =>
  urlKey(v)
    .match(/^github\.com\/([^/]+\/[^/?#]+)/i)?.[1]
    .replace(/\.git$/i, "")
    .toLowerCase() ?? "";
const links = (v: string) =>
  v.match(/https?:\/\/[^\s<>"']+/g)?.map((s) => s.replace(/[.,;:)\]}]+$/, "")) ?? [];
const keys = (urls: string[]) =>
  urls.flatMap((u) => {
    const k = urlKey(u);
    if (/^(?:dx\.)?doi.org\//i.test(k)) return [`doi:${k.replace(/^(?:dx\.)?doi.org\//i, "").toLowerCase()}`];
    if (/^arxiv.org\/abs\//i.test(k))
      return [`arxiv:${k.replace(/^arxiv.org\/abs\//i, "").replace(/v\d+$/, "")}`];
    return [];
  });
const papers = groupWorks(
  rawPapers.filter((p) => p.dateAnomaly !== "future" && valid(p.publishedAt) && paperScope(p) === "core"),
  { titleAuthors: false },
)
  .map((g) => [...g].sort((a, b) => b.abstract.length - a.abstract.length || a.id.localeCompare(b.id))[0])
  .sort((a, b) => a.id.localeCompare(b.id));
const medical =
  /\b(?:medical imag\w*|mri|ct|ultrasound|radiolog\w*|histopatholog\w*|retina\w*|fundus|mammogra\w*|x.ray|brain|tumou?r|lesion)\b|医学影像|超声|病理|脑|肿瘤|病灶/iu;
const eligible = source.records
  .filter(
    (s) =>
      valid(s.observedAt) &&
      (!s.publishedAt || valid(s.publishedAt)) &&
      (s.relevance?.level === "direct" || (!s.relevance && medical.test(`${s.title} ${s.summary}`))),
  )
  .sort((a, b) => a.id.localeCompare(b.id));
const parent = eligible.map((_, i) => i);
const root = (i: number): number => {
  while (parent[i] !== i) {
    parent[i] = parent[parent[i]];
    i = parent[i];
  }
  return i;
};
const seen = new Map<string, number>();
eligible.forEach((s, i) => {
  for (const u of [s.url, s.kind === "news" ? s.originalUrl : null]) {
    const k = u && (s.kind === "github" ? repoKey(u) : urlKey(u));
    if (!k) continue;
    const key = `${s.kind}:${k}`;
    const prev = seen.get(key);
    if (prev !== undefined) parent[root(i)] = root(prev);
    seen.set(key, i);
  }
});
const signals = eligible.filter((_, i) => root(i) === i);
const corpus = [
  ...papers.map((p) => ({
    id: p.id,
    kind: "paper",
    title: p.title,
    url: p.url,
    text: `${p.title}. ${p.originalAbstract || p.abstract}`,
    date: p.publishedAt,
    keys: [
      ...([p.doi, p.relatedDoi].filter(Boolean) as string[]).map(
        (v) => `doi:${v.replace(/^https?:\/\/(?:dx\.)?doi.org\//i, "").toLowerCase()}`,
      ),
      ...(p.arxivId ? [`arxiv:${p.arxivId.replace(/v\d+$/, "")}`] : []),
      ...links(p.originalAbstract || p.abstract)
        .map(repoKey)
        .filter(Boolean)
        .map((v) => `repo:${v}`),
    ],
  })),
  ...signals.map((s) => ({
    id: s.id,
    kind: s.kind,
    title: s.title,
    url: s.url,
    text: `${s.title}. ${s.summary} ${s.kind === "github" ? s.readmeExcerpt : ""}`,
    date: s.kind === "github" ? s.pushedAt : s.publishedAt,
    keys: [
      ...keys(s.relatedUrls),
      ...(s.kind === "github"
        ? [`repo:${repoKey(s.url)}`]
        : s.relatedUrls
            .map(repoKey)
            .filter(Boolean)
            .map((v) => `repo:${v}`)),
    ],
  })),
];
const start = performance.now();
const baseline = analyzeResearch({ papers: rawPapers, signals: source.records, asOf });
const elapsedMs = performance.now() - start;
const counts = Object.fromEntries(
  ["paper", "github", "news"].map((k) => [
    k,
    corpus.filter((r) => r.kind === k && valid(r.date) && r.date.slice(0, 10) >= baseline.windowStart).length,
  ]),
);
assert.deepEqual(counts, baseline.totals);
assert.equal(papers.length, baseline.historyTotal);
const codeByKey = new Map<string, { id: string; repo: string }[]>();
for (const s of signals) {
  if (!isMaintainedRepository(s, asOf)) continue;
  const repo = repoKey(s.url);
  for (const key of [`repo:${repo}`, ...keys(s.relatedUrls)]) {
    const a = codeByKey.get(key) ?? [];
    a.push({ id: s.id, repo });
    codeByKey.set(key, a);
  }
}
const features = papers.map((p, i) => {
  const text = corpus[i].text;
  const { logicProblems, data, repositories, dataOnly } = extractPaperEvidence(
    p.originalAbstract || p.abstract,
  );
  // Keep the original retrieval corpus and split keys independent of the stricter evidence rules.
  const paperKeys = [
    ...corpus[i].keys.filter((k) => !k.startsWith("repo:")),
    ...repositories.map((repo) => `repo:${repo}`),
  ];
  const matches = paperKeys.flatMap((key) => codeByKey.get(key) ?? []);
  return {
    id: p.id,
    date: p.publishedAt.slice(0, 10),
    logicProblems,
    data: [...new Set(data.map(({ link }) => urlKey(link)))],
    code: [...new Set(matches.filter(({ repo }) => !dataOnly.has(repo)).map(({ id }) => id))],
    niches: T.directions
      .filter((d) => d.pattern.test(text))
      .flatMap((d) =>
        T.problems
          .filter((r) => r.pattern.test(text))
          .flatMap((r) =>
            T.scenarios.filter((s) => s.pattern.test(text)).map((s) => `${d.id}:${r.id}:${s.id}`),
          ),
      ),
  };
});
for (const n of baseline.niches) {
  const f = features.filter((p) => p.niches.includes(n.id));
  assert.equal(f.length, n.count);
  const problem = n.id.split(":")[1];
  assert.equal(f.filter((p) => p.logicProblems.includes(problem)).length, n.logicPapers, n.id);
  const ds = new Map<string, typeof f>();
  for (const p of f)
    for (const d of p.data) {
      const a = ds.get(d) ?? [];
      a.push(p);
      ds.set(d, a);
    }
  const spans = [...ds.values()].map((references) => {
    const dates = references.map((p) => p.date).sort();
    const span = (Date.parse(dates.at(-1)!) - Date.parse(dates[0])) / 86400000;
    return { span, linked: span >= 365 && references.some((p) => p.code.length) };
  });
  const linked = spans.filter((s) => s.linked);
  const best = Math.max(0, ...(linked.length ? linked : spans).map((s) => s.span));
  assert.equal(best, n.dataSpanDays, n.id);
  assert.equal(ds.size > 0, !!n.data.length, n.id);
  assert.equal(
    f.some((p) => p.code.length),
    !!n.code.length,
    n.id,
  );
}
const maskIdentifiers = (s: string) =>
  s
    .replace(/https?:\/\/[^\s<>]+|www\.[^\s<>]+/g, " ")
    .replace(/10\.\d{4,9}\/\S+|\b\d{4}\.\d{4,5}(?:v\d+)?\b/g, " ")
    .replace(/<[^>]*>/g, " ");
const rows = corpus.map((r) => ({
  ...r,
  inWindow: valid(r.date) && r.date.slice(0, 10) >= baseline.windowStart,
  rule: T.directions.map((d) => Number(d.pattern.test(r.text))),
  maskedRule: T.directions.map((d) => Number(d.pattern.test(maskIdentifiers(r.text)))),
  facets: Object.fromEntries(
    ["problems", "methods", "scenarios"].map((k) => [
      k,
      T[k as "problems"].filter((d) => d.pattern.test(r.text)).map((d) => d.id),
    ]),
  ),
}));
for (const d of baseline.directions)
  for (const kind of ["paper", "github", "news"] as const)
    assert.equal(
      rows.filter(
        (r) => r.inWindow && r.kind === kind && r.rule[T.directions.findIndex((x) => x.id === d.id)],
      ).length,
      d.counts[kind],
    );
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const digest = hash(JSON.stringify(rows));
const metadata = {
  asOf,
  windowStart: baseline.windowStart,
  collectedAt: snapshot.collectedAt,
  signalsGeneratedAt: source.generatedAt,
  inputPapers: rawPapers.length,
  inputSignals: source.records.length,
  corpusSha256: digest,
  protocolSha256: hash(JSON.stringify(protocol)),
  engineSha256: hash(await readFile("lib/integrated-analysis.ts", "utf8")),
  summaryKinds: Object.fromEntries(
    [...new Set(source.records.map((s) => s.summaryKind))].map((k) => [
      k,
      source.records.filter((s) => s.summaryKind === k).length,
    ]),
  ),
  sourceStates: source.sources,
  productionElapsedMs: elapsedMs,
};
const output = process.argv[2] ?? "/private/tmp/oevryn-analysis-corpus.json";
await writeFile(
  output,
  JSON.stringify({
    metadata,
    rows,
    features,
    baseline,
    ruleNames: T.directions.map((d) => ({ id: d.id, label: d.label.zh })),
  }),
);
await writeFile(
  process.argv[3] ?? "eval/analysis-benchmark/manifest.json",
  JSON.stringify(
    {
      ...metadata,
      totals: baseline.totals,
      historyTotal: baseline.historyTotal,
      excluded: baseline.excluded,
      duplicates: baseline.duplicates,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify({
    output,
    rows: rows.length,
    papers: papers.length,
    counts,
    niches: baseline.niches.length,
    corpusSha256: digest,
  }),
);
