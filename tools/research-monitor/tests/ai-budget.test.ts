import test from "node:test";
import assert from "node:assert/strict";
import { abstractExcerpt, prepareAiEvidence, buildAiMessages } from "./helpers/evidence-fixtures";
import type { Paper } from "../lib/types";
const paper = (id: string, abstract: string): Paper => ({
  id,
  title: `Medical imaging ${id}`,
  abstract,
  authors: [],
  affiliations: [],
  doi: null,
  source: "Test",
  sources: ["Test"],
  status: "published",
  publishedAt: "2026-09-01",
  updatedAt: null,
  firstSeenAt: "2026-09-02",
  venue: null,
  url: "https://example.org",
  tasks: [],
  tracks: [],
  methods: [],
  modalities: [],
  organs: [],
  humanSignals: [],
  evidence: [],
  reviewStatus: "unreviewed",
  provenance: [],
});
test("long background does not crowd out methods results and limitations", () => {
  const abstract =
    "BACKGROUND: " +
    "Imaging is useful. ".repeat(100) +
    " METHODS: We developed a three dimensional reconstruction network." +
    " RESULTS: External validation achieved comparable accuracy." +
    " CONCLUSION: Clinical benefit remains untested; performance was not superior.";
  const excerpt = abstractExcerpt(paper("a", abstract), 500);
  assert.ok(excerpt.length <= 500);
  assert.match(excerpt, /three dimensional/);
  assert.match(excerpt, /External validation/);
  assert.match(excerpt, /not superior/);
  assert.match(excerpt, /excerpt omitted/);
});
test("tight budgets retain whole sentences, complete markers, and negative conclusions", () => {
  const source =
    "BACKGROUND: " +
    "An imaging challenge. ".repeat(60) +
    " METHODS: We developed a thyroid ultrasound model using a prospective cohort." +
    " RESULTS: We achieved a sensitivity of 80 percent." +
    " FINDINGS: The external test performed poorly." +
    " CONCLUSION: Clinical benefit remains untested; performance was not superior.";
  const record = paper("tight", source);
  for (const budget of [300, 180, 80]) {
    const excerpt = abstractExcerpt(record, budget);
    assert.ok(excerpt.length <= budget);
    assert.match(excerpt, /CONCLUSION: Clinical benefit remains untested; performance was not superior\./);
    const passages = excerpt.split("\n[... excerpt omitted ...]\n");
    for (const passage of passages) assert.ok(source.includes(passage));
    assert.ok(!excerpt.startsWith("[..."));
    assert.ok(!excerpt.endsWith("excerp"));
  }
  assert.equal(record.abstract, source);
  assert.match(
    abstractExcerpt(
      paper("chinese", "背景说明。".repeat(100) + "方法：构建分割模型。结果：多中心测试仍有局限。"),
      80,
    ),
    /局限。/,
  );
});

test("an oversized source sentence is explicitly omitted rather than clipped", () => {
  const original = "METHODS: " + "observational ".repeat(100) + "not superior.";
  const record = { ...paper("long-sentence", "Display translation"), originalAbstract: original };
  const data = prepareAiEvidence(
    [record],
    { mode: "landscape", question: "", locale: "en", from: "2026-01-01", to: "2026-10-20", horizonMonths: 6 },
    4,
    new Date("2026-10-21"),
  );
  for (const budget of [180, 80]) {
    assert.equal(abstractExcerpt(record, budget), "");
    const messages = buildAiMessages(data, budget);
    const projected = JSON.parse(messages[1].content).papers[0];
    assert.equal(projected.id, record.id);
    assert.equal(projected.abstract, "");
    assert.equal(projected.abstractExcerptStatus, "omitted-budget");
    assert.match(messages[0].content, /not missing source data/);
  }
  assert.equal(record.originalAbstract, original);
  assert.equal(record.abstract, "Display translation");
});
