import { inferTeams, type Team } from "../lib/atlas-teams";

export type City = { name: string; country: string; lat: number; lon: number };
export type Institution = { name: string; city: number };
export type Credit = { institution: number; inferred?: boolean; authors: string[] };
export type Paper = {
  id: string;
  title: string;
  url: string;
  date: string;
  source: string;
  directions: string[];
  groups: Credit[];
  enrichment?: string;
};
export type Atlas = {
  schema?: string;
  folioEditionSha256?: string;
  coverage?: { external: number; inferred: number };
  asOf: string;
  generatedAt: string;
  total: number;
  cities: City[];
  institutions: Institution[];
  papers: Paper[];
};
export type Hub = { city: number; papers: Paper[]; institutions: number[]; teams: Team[] };
export type Link = { a: number; b: number; count: number };
export type Metric = "papers" | "institutions" | "teams";
export type Tab = "cities" | "links" | Metric;
export const metrics: Metric[] = ["papers", "institutions", "teams"];
export const names = {
  cities: "Cities",
  links: "Links",
  papers: "Papers",
  institutions: "Institutions",
  teams: "Teams",
};
export const directions: Record<string, string> = {
  segmentation: "Segmentation",
  diagnosis: "Detection & diagnosis",
  prediction: "Quantitative imaging",
  reconstruction: "Reconstruction",
  foundation: "Foundation models",
  registration: "Registration & motion",
  generation: "Image synthesis",
};
export const format = (n: number) => n.toLocaleString("en-US");
export const dateLabel = (iso: string, short = false) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString(short ? "en-US" : "en-GB", {
    timeZone: "UTC",
    ...(!short && { day: "numeric" }),
    month: "short",
    year: "numeric",
  });
const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function prepare(data: Atlas) {
  const teams = inferTeams(data.papers);
  const places = data.institutions.map((i) => {
    const c = data.cities[i.city];
    return fold([i.name, c.name, c.country].join(" "));
  });
  const rows = data.papers.map((p) => ({
    paper: p,
    title: fold(p.title + " " + p.id),
    groups: p.groups.map((g) => ({ credit: g, place: places[g.institution], people: g.authors.map(fold) })),
  }));
  const date = new Date(data.asOf + "T00:00:00Z");
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7),
  );
  return { data, teams, rows, months };
}
export type Index = ReturnType<typeof prepare>;
export function matches(index: Index, query: string, direction: string) {
  const words = fold(query).split(" ").filter(Boolean);
  const result: Paper[] = [];
  const histogram = index.months.map(() => 0);
  for (const { paper, title, groups } of index.rows) {
    if (direction && !paper.directions.includes(direction)) continue;
    let row = paper;
    if (words.length) {
      const missing = words.filter((w) => !title.includes(w));
      if (missing.length) {
        const credits = groups
          .filter((g) => {
            const authorTerms = missing.filter((word) => !g.place.includes(word));
            return (
              !authorTerms.length ||
              g.people.some((person) => authorTerms.every((word) => person.includes(word)))
            );
          })
          .map((g) => g.credit);
        if (!credits.length) continue;
        row = { ...paper, groups: credits };
      }
    }
    result.push(row);
    const m = index.months.indexOf(row.date.slice(0, 7));
    if (m >= 0) histogram[m]++;
  }
  return { result, histogram };
}
export function inPeriod(date: string, period: string, asOf: string) {
  if (!period) return true;
  if (period === "30d" || period === "90d" || period === "365d")
    return date <= asOf && Date.parse(asOf) - Date.parse(date) < parseInt(period) * 86400000;
  return date.slice(0, 7) === period;
}

function bucket<T>(buckets: Map<number, T[]>, id: number, value: T) {
  const list = buckets.get(id);
  if (list) list.push(value);
  else buckets.set(id, [value]);
}

// Each paper contributes at most once to a city, institution and unordered city pair.
export function summarize(index: Index, rows: Paper[], period: string) {
  const { institutions, asOf } = index.data;
  const byInstitution = new Map<number, Paper[]>();
  const byCity = new Map<number, Paper[]>();
  const edges = new Map<string, Link>();
  const papers = rows
    .filter((p) => inPeriod(p.date, period, asOf))
    .sort((a, b) => b.date.localeCompare(a.date));
  const countries = new Set<string>();
  for (const p of papers) {
    const cities = new Set<number>();
    for (const id of new Set(p.groups.map((g) => g.institution))) {
      bucket(byInstitution, id, p);
      cities.add(institutions[id].city);
    }
    const ids = [...cities].sort((a, b) => a - b);
    for (const [i, a] of ids.entries()) {
      bucket(byCity, a, p);
      countries.add(index.data.cities[a].country);
      for (let j = i + 1; j < ids.length; j++) {
        const b = ids[j],
          key = a + ":" + b;
        const link = edges.get(key);
        if (link) link.count++;
        else edges.set(key, { a, b, count: 1 });
      }
    }
  }
  const ranked = [...byInstitution.keys()].sort(
    (a, b) =>
      byInstitution.get(b)!.length - byInstitution.get(a)!.length ||
      institutions[a].name.localeCompare(institutions[b].name),
  );
  const localInstitutions = new Map<number, number[]>();
  for (const id of ranked) bucket(localInstitutions, institutions[id].city, id);
  // Teams are defined once per edition. Show their matching evidence for the active filter.
  const teams: Team[] = [];
  for (const t of index.teams) {
    const matches = byInstitution.get(t.institution)?.filter((p) => t.papers.includes(p.id));
    if (matches?.length) teams.push({ ...t, papers: matches.map((p) => p.id) });
  }
  teams.sort((a, b) => b.papers.length - a.papers.length);
  const localTeams = new Map<number, Team[]>();
  for (const t of teams) bucket(localTeams, institutions[t.institution].city, t);
  const hubs: Hub[] = [...byCity.entries()].map(([city, papers]) => ({
    city,
    papers,
    institutions: localInstitutions.get(city)!,
    teams: localTeams.get(city) ?? [],
  }));
  const links = [...edges.values()].sort((a, b) => b.count - a.count);
  return { papers, institutions: ranked, teams, hubs, links, byInstitution, countries: countries.size };
}
export type Summary = ReturnType<typeof summarize>;

// Restore all bylines for a city's matching works, without admitting unrelated
// papers when the search was for a place, an institution or an author.
export function cityNetwork(index: Index, results: Summary, city: number) {
  const matches = new Set(results.hubs.find((h) => h.city === city)?.papers.map((p) => p.id));
  return summarize(
    index,
    index.data.papers.filter((p) => matches.has(p.id)),
    "",
  );
}

export function rankHubs(results: Summary, metric: Metric) {
  return results.hubs
    .filter((h) => h[metric].length)
    .sort((a, b) => b[metric].length - a[metric].length || b.papers.length - a.papers.length);
}
export type Options = {
  metric: Metric;
  period: string;
  direction: string;
  query: string;
  labels: boolean;
  links: boolean;
  flat: boolean;
};
export function readOptions(params: URLSearchParams, months: string[]): Options {
  const metric = params.get("metric") as Metric;
  const period = params.get("period") || "";
  const direction = params.get("direction") || "";
  const layers = (params.get("layers") ?? "labels,links").split(",");
  return {
    metric: metrics.includes(metric) ? metric : "papers",
    period: [...months, "30d", "90d", "365d"].includes(period) ? period : "",
    direction: Object.hasOwn(directions, direction) ? direction : "",
    query: (params.get("q") || "").slice(0, 120),
    labels: layers.includes("labels"),
    links: layers.includes("links"),
    flat: params.get("view") === "map",
  };
}
