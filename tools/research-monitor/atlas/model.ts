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
const monthStyle = { timeZone: "UTC", month: "short", year: "numeric" } as const;
const monthLabel = new Intl.DateTimeFormat("en-US", monthStyle);
const dayLabel = new Intl.DateTimeFormat("en-GB", { ...monthStyle, day: "numeric" });
export function dateLabel(iso: string, short = false) {
  const date = Date.parse(iso + "T00:00:00Z");
  return Number.isNaN(date) ? "Invalid Date" : (short ? monthLabel : dayLabel).format(date);
}

function fold(s: string) {
  // Most names are already plain Latin words. Keep the Unicode path for
  // compatibility characters, accents and non-Latin scripts.
  if (/^[a-z0-9]+(?: [a-z0-9]+)*$/i.test(s)) return s.toLowerCase();
  if (!/[^\x00-\x7f]/.test(s))
    return s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function searchRow(p: Paper, data: Atlas, places: string[]) {
  return {
    title: fold(p.title + " " + p.id),
    groups: p.groups.map((credit) => {
      const id = credit.institution;
      if (places[id] === undefined) {
        const org = data.institutions[id],
          city = data.cities[org.city];
        places[id] = fold([org.name, city.name, city.country].join(" "));
      }
      return { credit, place: places[id], people: credit.authors.map(fold) };
    }),
  };
}
export function prepare(data: Atlas) {
  const teams = inferTeams(data.papers);
  const rows: ReturnType<typeof searchRow>[] = [],
    places: string[] = [];
  // Index in small idle batches after first paint. Queries can finish an
  // incomplete index synchronously, so Enter always sees the whole edition.
  function warmSearch(limit = 256) {
    const end = Math.min(data.papers.length, rows.length + limit);
    while (rows.length < end) rows.push(searchRow(data.papers[rows.length], data, places));
    return rows.length === data.papers.length;
  }
  const date = new Date(data.asOf + "T00:00:00Z");
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7),
  );
  return {
    data,
    warmSearch,
    teams,
    get rows() {
      warmSearch(data.papers.length);
      return rows;
    },
    months,
  };
}
export type Index = ReturnType<typeof prepare>;

// Terms left after matching the title and place must all refer to one author.
function bylineMatches(place: string, people: string[], terms: string[], count: number) {
  let first = 0;
  while (first < count && place.includes(terms[first])) first++;
  if (first === count) return true;
  peopleLoop: for (let i = 0; i < people.length; i++) {
    const person = people[i];
    if (!person.includes(terms[first])) continue;
    for (let j = first + 1; j < count; j++)
      if (!person.includes(terms[j]) && !place.includes(terms[j])) continue peopleLoop;
    return true;
  }
  return false;
}

export function matches(index: Index, query: string, direction: string) {
  const words = fold(query).split(" ").filter(Boolean);
  const search = words.length ? index.rows : null;
  const missing: string[] = [];
  const result: Paper[] = [];
  const histogram = index.months.map(() => 0);
  for (let i = 0; i < index.data.papers.length; i++) {
    const paper = index.data.papers[i];
    if (direction && !paper.directions.includes(direction)) continue;
    let row = paper;
    if (search) {
      const { title, groups } = search[i];
      let count = 0;
      for (const word of words) if (!title.includes(word)) missing[count++] = word;
      if (count) {
        let credits: Credit[] | undefined;
        for (const g of groups)
          if (bylineMatches(g.place, g.people, missing, count)) (credits ??= []).push(g.credit);
        if (!credits) continue;
        row = { ...paper, groups: credits };
      }
    }
    result.push(row);
    const m = index.months.indexOf(row.date.slice(0, 7));
    if (m >= 0) histogram[m]++;
  }
  return { result, histogram };
}
function periodFilter(period: string, asOf: string) {
  if (period === "30d" || period === "90d" || period === "365d") {
    const after = Date.parse(asOf) - parseInt(period) * 86400000;
    return (date: string) => date <= asOf && Date.parse(date) > after;
  }
  return (date: string) => !period || date.slice(0, 7) === period;
}
export function inPeriod(date: string, period: string, asOf: string) {
  return periodFilter(period, asOf)(date);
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
  const edges = new Map<number, Link>();
  const include = periodFilter(period, asOf);
  const papers = period ? rows.filter((p) => include(p.date)) : rows.slice();
  papers.sort((a, b) => b.date.localeCompare(a.date));
  const countries = new Set<string>();
  // Stamp each credited institution once per paper. City lists are short
  // (usually one or two cities) and can reuse the same scratch array.
  const seen = new Uint32Array(institutions.length);
  const counts = new Uint32Array(institutions.length);
  const ids: number[] = [];
  for (let n = 0; n < papers.length; n++) {
    const p = papers[n];
    ids.length = 0;
    for (const { institution: id } of p.groups) {
      if (seen[id] === n + 1) continue;
      seen[id] = n + 1;
      counts[id]++;
      bucket(byInstitution, id, p);
      const city = institutions[id].city;
      if (!ids.includes(city)) ids.push(city);
    }
    if (ids.length > 1) ids.sort((a, b) => a - b);
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i];
      bucket(byCity, a, p);
      countries.add(index.data.cities[a].country);
      for (let j = i + 1; j < ids.length; j++) {
        const b = ids[j],
          key = a * index.data.cities.length + b;
        const link = edges.get(key);
        if (link) link.count++;
        else edges.set(key, { a, b, count: 1 });
      }
    }
  }
  const ranked = [...byInstitution.keys()].sort(
    (a, b) => counts[b] - counts[a] || institutions[a].name.localeCompare(institutions[b].name),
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
