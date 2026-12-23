import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect } from "./test-support";
import { catalogIntegrity, checkIntegrity } from "../lib/integrity";
import type { Page } from "@playwright/test";

const digest = (text: string) => createHash("sha256").update(text).digest("hex");

async function publish(page: Page, legacy = false) {
  const read = async (kind: string) =>
    JSON.parse(await readFile(".e2e-dist/data/folio-" + kind + ".json", "utf8"));
  const edition = await read("edition");
  const rows = await read("papers");
  const index = {
    checked: edition.asOf,
    total: 1,
    events: [
      {
        record: "99",
        date: edition.asOf,
        type: "retraction" as const,
        doi: "10.1000/test",
        pmid: "",
        noticeDoi: "10.1000/notice",
        noticePmid: "",
      },
    ],
  };
  if (legacy) {
    delete edition.integrityVersion;
  } else {
    edition.publicationIndex = index;
    const cases = [
      { abstract: "Images were randomly assigned to training and test sets." },
      { abstract: "Sensitivity was 117%." },
      { abstract: "", title: "Correction: Test study" },
      { abstract: "Example", doi: "10.1000/test" },
      { abstract: "" },
    ];
    for (const [i, patch] of cases.entries()) {
      const p = { ...rows[i], ...patch };
      const { abstract, ...row } = p;
      rows[i] = { ...row, integrity: catalogIntegrity(checkIntegrity(p, edition.asOf, index)) };
    }
  }
  const catalog = JSON.stringify(rows);
  edition.papers = rows.slice(0, 5);
  edition.hashes.papers = digest(catalog);
  const body = JSON.stringify(edition);
  await page.route("**/deployment.json*", (r) => r.fulfill({ json: { folioEditionSha256: digest(body) } }));
  await page.route("**/folio-edition.json*", (r) => r.fulfill({ body, contentType: "application/json" }));
  await page.route("**/folio-papers.json*", (r) =>
    r.fulfill({ body: catalog, contentType: "application/json" }),
  );
  return rows;
}

test("integrity filtering combines with search, keeps missing data and displays notice evidence", async ({
  page,
}) => {
  const rows = await publish(page);
  let abstracts = 0;
  page.on("request", (r) => {
    if (r.url().includes("folio-abstracts/")) abstracts++;
  });
  await page.goto("./#/papers/library");
  const select = page.getByRole("combobox", { name: "Integrity checks", exact: true });
  const cards = page.locator(".feeditem");
  await expect(cards).toHaveCount(10);
  await select.selectOption("exclude-retracted");
  await expect(cards).toHaveCount(9);
  await select.selectOption("hide");
  await expect(cards).toHaveCount(6);
  await expect(cards.filter({ hasText: rows[4].title })).toHaveCount(1);
  await select.selectOption("review");
  await expect(cards).toHaveCount(2);
  await page.locator("#q").fill(rows[1].title);
  await expect(cards).toHaveCount(1);
  await page.locator("#q").fill("");
  await select.selectOption("numbers");
  await expect(cards).toHaveCount(1);
  expect(abstracts).toBe(0);
  await cards.locator("h3 button").click();
  await expect(page.locator(".integrity-detail blockquote")).toContainText("117%");
  await page.keyboard.press("Escape");
  await select.selectOption("retracted");
  await cards.locator("h3 button").click();
  await expect(page.locator(".integrity-detail a")).toHaveAttribute("href", "https://doi.org/10.1000/notice");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 375, height: 800 });
  for (const mode of ["notice", "split", "unknown"]) {
    await select.selectOption(mode);
    await expect(cards).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole("button", { name: "How checks work" }).click();
  await expect(page.getByRole("dialog")).toContainText("CLAIM");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(cards).toHaveCount(10);
  await expect(select).toHaveValue("");
});

test("legacy editions are explicitly unchecked", async ({ page }) => {
  await publish(page, true);
  await page.goto("./#/papers");
  await expect(page.locator(".feeditem")).toHaveCount(10);
  await expect(page.locator("#main")).toContainText("no integrity checks");
  await expect(page.locator("#integrity")).toHaveCount(0);
});

test("cleaned editions expose check coverage and project evidence without restoring exclusions", async ({
  page,
}) => {
  const read = async (name: string) =>
    JSON.parse(await readFile(".e2e-dist/data/folio-" + name + ".json", "utf8"));
  const edition = await read("edition");
  const rows = await read("papers");
  const screening = {
    checked: edition.asOf,
    pubmed: edition.asOf,
    retracted: 2,
    withdrawn: 1,
    riskPapers: 0,
    riskProjects: 0,
    threshold: 80,
    projects: 3,
    projectReferences: 2,
    references: 4,
    referencePapers: 1,
    imagePapers: 1,
    figures: 2,
    metrics: 10,
    artifacts: 2,
    independent: 0,
    findings: {
      "github:group/demo": [
        { kind: "repro", detail: "Check example cohort", review: true, url: "https://github.com/group/demo" },
      ],
    },
  };
  edition.integrityVersion = 1;
  edition.publicationIndex = { checked: edition.asOf, total: 100, events: [], screening };
  rows[0].sample = { figures: 2, sampled: 4, verified: 3 };
  rows[1].integrity = { state: "unflagged", reasons: [{ kind: "repro", message: "Test artifact agrees." }] };
  edition.papers = rows.slice(0, 5);
  const catalog = JSON.stringify(rows);
  edition.hashes.papers = digest(catalog);
  const body = JSON.stringify(edition);
  await page.route("**/deployment.json*", (r) => r.fulfill({ json: { folioEditionSha256: digest(body) } }));
  await page.route("**/folio-edition.json*", (r) => r.fulfill({ body, contentType: "application/json" }));
  await page.route("**/folio-papers.json*", (r) =>
    r.fulfill({ body: catalog, contentType: "application/json" }),
  );
  await page.goto("./#/papers/library");
  const filter = page.locator("#integrity");
  await expect(filter).toBeVisible();
  await expect(filter).not.toContainText("Exclude retracted");
  for (const k of ["image", "reference", "repro"]) {
    await filter.selectOption(k);
    await expect(page.locator(".feeditem")).toHaveCount(1);
    await page.locator(".feeditem h3 button").click();
    await expect(page.locator(".integrity-detail")).toContainText(
      k === "repro" ? "artifact agrees" : "3 of 4 checked references matched",
    );
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "How checks work" }).click();
  await expect(page.getByRole("dialog")).toContainText("2 retracted papers");
  await expect(page.getByRole("dialog")).toContainText("Check example cohort");
});
