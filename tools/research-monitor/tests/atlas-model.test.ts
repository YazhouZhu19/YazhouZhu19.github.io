import assert from "node:assert/strict";
import test from "node:test";
import {
  cityNetwork,
  dateLabel,
  inPeriod,
  matches,
  prepare,
  rankHubs,
  readOptions,
  summarize,
  type Atlas,
  type Paper,
} from "../atlas/model";

function paper(id: string, date: string, title: string, direction: string, groups: Paper["groups"]): Paper {
  return {
    id,
    date,
    title,
    directions: [direction],
    groups,
    source: "Europe PMC",
    url: `https://example.org/${id}`,
  };
}

// Synthetic publications. Two institutions share a city, and two cities share a country.
const lab = { institution: 0, authors: ["Sofía García", "Omar Chen"] };
const data: Atlas = {
  asOf: "2024-03-01",
  generatedAt: "2024-03-01T12:00:00Z",
  total: 5,
  cities: [
    { name: "Zürich", country: "Switzerland", lat: 47.38, lon: 8.54 },
    { name: "Basel", country: "Switzerland", lat: 47.56, lon: 7.59 },
    { name: "Boston", country: "United States", lat: 42.36, lon: -71.06 },
  ],
  institutions: [
    { name: "University Hospital Zürich", city: 0 },
    { name: "ETH Zürich", city: 0 },
    { name: "University of Basel", city: 1 },
    { name: "Massachusetts General Hospital", city: 2 },
  ],
  papers: [
    paper("doi:10.1234/brain", "2024-02-29", "Brain MRI segmentation", "segmentation", [
      lab,
      { institution: 0, authors: ["Mia Bell"] },
      { institution: 1, authors: ["Nina Vega"] },
      { institution: 2, authors: ["Jia Liu"] },
      { institution: 3, authors: ["Eva Cooper"] },
    ]),
    paper("spine", "2024-01-31", "Spinal MRI registration", "registration", [
      { institution: 3, authors: ["Lin Lee"] },
      lab,
    ]),
    paper("lung", "2024-03-01", "CT lung nodule detection", "diagnosis", [
      { institution: 2, authors: ["Jia Liu"] },
    ]),
    paper("archive", "2023-03-03", "Retinal lesion detection", "diagnosis", [
      { institution: 2, authors: ["Hana Kumar"] },
    ]),
  ],
};
const index = prepare(data);
const ids = (papers: Paper[]) => papers.map((p) => p.id);

test("blank and direction-only views skip text indexing, then reuse one index per edition", () => {
  let reads = 0;
  const item = {
    ...data.papers[0],
    get title() {
      reads++;
      return "ＭＲＩ — lésion";
    },
  };
  const fresh = prepare({ ...data, papers: [item] });
  const blank = matches(fresh, "  / ", "segmentation");
  assert.equal(summarize(fresh, blank.result, "30d").papers[0], item);
  assert.equal(reads, 0);
  assert.equal(matches(fresh, "MRI lesion", "").result[0], item);
  const warm = fresh.rows;
  assert.equal(reads, 1);
  assert.equal(matches(fresh, "lesion", "").result[0], item);
  assert.equal(fresh.rows, warm);
  assert.equal(reads, 1);
});

test("a search during idle indexing includes bylines in the last batch", () => {
  const partial = prepare(data);
  assert.equal(partial.warmSearch(1), false);
  assert.deepEqual(ids(matches(partial, "Hana Kumar", "").result), ["archive"]);
  assert.equal(partial.warmSearch(1), true);
  assert.equal(partial.rows.length, data.papers.length);
});

test("UTC publication labels stay consistent in both the timeline and paper list", () => {
  assert.equal(dateLabel("2024-02-29"), "29 Feb 2024");
  assert.equal(dateLabel("2024-02-29", true), "Feb 2024");
  assert.equal(dateLabel("invalid"), "Invalid Date");
});

test("each paper counts once per institution, city and unordered city pair", () => {
  const all = summarize(index, data.papers, "");
  assert.deepEqual(ids(all.papers), ["lung", "doi:10.1234/brain", "spine", "archive"]);
  assert.equal(all.countries, 2);
  assert.equal(all.institutions.length, 4);
  assert.equal(all.byInstitution.get(0)?.length, 2);
  const [zurich] = rankHubs(all, "institutions");
  assert.equal(zurich.city, 0);
  assert.deepEqual(zurich.institutions, [0, 1]);
  assert.deepEqual(ids(zurich.papers), ["doi:10.1234/brain", "spine"]);
  assert.equal(rankHubs(all, "papers")[0].city, 1);
  assert.deepEqual(all.links, [
    { a: 0, b: 2, count: 2 },
    { a: 0, b: 1, count: 1 },
    { a: 1, b: 2, count: 1 },
  ]);
});

test("the 12-month histogram respects search and direction but does not drop older papers from All", () => {
  assert.equal(index.months.length, 12);
  assert.equal(index.months[0], "2023-04");
  assert.equal(index.months.at(-1), "2024-03");
  const { result, histogram } = matches(index, "", "");
  assert.equal(result.length, 4);
  assert.deepEqual(histogram, [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1]);
  assert.deepEqual(matches(index, "MRI", "registration").histogram.slice(-3), [1, 0, 0]);
  assert.deepEqual(ids(summarize(index, result, "2024-02").papers), ["doi:10.1234/brain"]);
  assert.deepEqual(ids(summarize(index, result, "30d").papers), ["lung", "doi:10.1234/brain"]);
});

test("rolling periods include the edition day and exactly N−1 previous days across leap day", () => {
  for (const [period, first, excluded] of [
    ["30d", "2024-02-01", "2024-01-31"],
    ["90d", "2023-12-03", "2023-12-02"],
    ["365d", "2023-03-03", "2023-03-02"],
  ]) {
    assert.ok(inPeriod(first, period, data.asOf));
    assert.ok(inPeriod(data.asOf, period, data.asOf));
    assert.ok(!inPeriod(excluded, period, data.asOf));
    assert.ok(!inPeriod("2024-03-02", period, data.asOf));
  }
});

test("title and ID searches keep all sites, while byline terms must match a single affiliation", () => {
  for (const query of ["BRAIN MRI", "doi:10.1234/brain"]) {
    const { result } = matches(index, query, "");
    assert.deepEqual(result, [data.papers[0]]);
  }
  const scoped = matches(index, "MRI hospital ZURICH Garcia", "segmentation");
  assert.deepEqual(
    scoped.result.map((p) => p.groups),
    [[lab]],
  );
  assert.deepEqual(summarize(index, scoped.result, "").links, []);
  assert.equal(matches(index, "United States", "").result.length, 2);
  assert.equal(matches(index, "Basel Garcia", "").result.length, 0);
  assert.equal(matches(index, "Sofia Chen", "").result.length, 0);
  assert.equal(matches(index, "MRI", "diagnosis").result.length, 0);
  assert.equal(data.papers[0].groups.length, 5);
});

test("searching one city still exposes the coauthors on the matching works", () => {
  const filtered = summarize(index, matches(index, "Zurich", "").result, "2024-02");
  assert.equal(filtered.links.length, 0);
  const network = cityNetwork(index, filtered, 0);
  assert.deepEqual(ids(network.papers), ["doi:10.1234/brain"]);
  assert.deepEqual(
    network.hubs.map((h) => h.city),
    [0, 1, 2],
  );
  assert.equal(network.links.length, 3);
});

test("edition teams survive one matching paper but disappear when their institution is excluded", () => {
  const filtered = summarize(index, data.papers, "2024-02");
  assert.deepEqual(filtered.teams, [{ ...lab, papers: ["doi:10.1234/brain"] }]);
  assert.deepEqual(
    rankHubs(filtered, "teams").map((h) => h.city),
    [0],
  );
  assert.equal(summarize(index, matches(index, "Boston", "").result, "").teams.length, 0);
  assert.equal(summarize(index, data.papers, "").teams[0].papers.length, 2);
});

test("URL options support shared map filters, an empty layer list, and safe fallbacks", () => {
  const read = (query: string) => readOptions(new URLSearchParams(query), index.months);
  const defaults = {
    metric: "papers",
    period: "",
    query: "",
    direction: "",
    labels: true,
    links: true,
    flat: false,
  };
  assert.deepEqual(read(""), defaults);
  assert.deepEqual(
    read("metric=teams&period=2024-02&direction=segmentation&q=brain+MRI&layers=links&view=map"),
    {
      metric: "teams",
      period: "2024-02",
      direction: "segmentation",
      query: "brain MRI",
      labels: false,
      links: true,
      flat: true,
    },
  );
  assert.deepEqual(read("period=90d&layers="), { ...defaults, period: "90d", labels: false, links: false });
  assert.deepEqual(read("metric=other&period=2022-12&direction=constructor&view=other"), defaults);
  assert.equal(read("q=" + "x".repeat(200)).query.length, 120);
});
