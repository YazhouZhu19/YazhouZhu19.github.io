import assert from "node:assert/strict";
import test from "node:test";
import { inferTeams } from "../lib/atlas-teams";

const paper = (id: string, authors: string[], institution = 1) => ({
  id,
  groups: [{ institution, authors }],
});
const a = "Ada Chen",
  b = "Bea Zhang",
  c = "Cai Wu";

test("the same byline in any order yields a single team with distinct papers", () => {
  const papers = [
    paper("third", [a, b, c, c]),
    paper("first", [c, b, a]),
    paper("second", [b, c, a, "One Time"]),
    paper("third", [b, c, a]),
  ];
  assert.deepEqual(inferTeams(papers), [
    { institution: 1, authors: [a, b, c], papers: ["third", "first", "second"] },
  ]);
  assert.deepEqual(inferTeams([papers[0], papers[3]]), []);
});

test("separate institutions and recurring subgroups keep their own evidence", () => {
  const papers = [
    paper("x", [a, b, c]),
    paper("y", [a, b, c]),
    paper("z", [a, b]),
    paper("w", [b, c]),
    paper("u", [a, c], 2),
    paper("v", [a, c], 3),
  ];
  assert.deepEqual(inferTeams(papers), [
    { institution: 1, authors: [a, b], papers: ["x", "y", "z"] },
    { institution: 1, authors: [b, c], papers: ["x", "y", "w"] },
    { institution: 1, authors: [a, b, c], papers: ["x", "y"] },
  ]);
});

test("full names tolerate case, Unicode composition and whitespace without initials or surname matching", () => {
  const invalid = [
    "",
    "A Chen",
    "A. Chen",
    "Chen",
    "Chen, A. L.",
    "AL Chen",
    "Imaging Study Group",
    "a@b.com",
  ];
  const authors = ["Élodie Li", "张三", "Ada Chen"];
  const papers = [
    paper("p", [...authors, "Bea Chen", ...invalid]),
    paper("q", ["  E\u0301lodie    Li", "张三", "ADA CHEN", "Ben Chen", ...invalid]),
  ];
  assert.deepEqual(inferTeams(papers), [{ institution: 1, authors, papers: ["p", "q"] }]);
  assert.deepEqual(inferTeams([paper("1", [a, a]), paper("2", [a, "ada chen"])]), []);
});

test("a large byline counts once and never expands into every author combination", () => {
  const authors = Array.from({ length: 2500 }, (_, i) => `Example Author ${i}`);
  const teams = inferTeams([paper("x", authors), paper("y", authors), paper("z", authors)]);
  assert.equal(teams.length, 1);
  assert.deepEqual(teams[0].authors, authors);
});
