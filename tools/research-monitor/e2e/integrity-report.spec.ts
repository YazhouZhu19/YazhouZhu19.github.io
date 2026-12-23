import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect } from "./test-support";
import type { Page } from "@playwright/test";

const path = "/research-monitor/integrity/";
const report = JSON.stringify({
  schemaVersion: 1,
  checked: "2026-12-23",
  collectedAt: "2026-12-23T00:00:00.000Z",
  threshold: 80,
  artifacts: 2,
  independent: 0,
  counts: {
    paper: { before: 18, scanned: 18, retained: 17, removed: 1, review: 1 },
    github: { before: 2, scanned: 2, retained: 2, removed: 0, review: 1 },
  },
  checks: [
    { id: "image", kind: "paper", total: 18, checked: 2, missing: 8, failed: 1, pending: 7, units: 4 },
    { id: "reference", kind: "github", total: 2, checked: 1, missing: 1, failed: 0, pending: 0 },
  ],
  records: [
    {
      id: "doi:10.2345/abc",
      kind: "paper",
      state: "removed",
      reason: "retracted",
      doi: "10.2345/abc",
      pmid: "3344",
      evidence: [
        {
          family: "publication",
          detail: "Original article retracted",
          url: "https://pubmed.ncbi.nlm.nih.gov/3344/",
        },
      ],
    },
    {
      id: "github:test/project",
      title: "test/project",
      kind: "github",
      state: "review",
      score: 15,
      evidence: [
        { family: "reference", detail: "<img src=x> Review the citation", url: "javascript:alert(1)" },
      ],
    },
    {
      id: "p1",
      title: "Cardiac MR",
      kind: "paper",
      state: "review",
      evidence: [{ family: "image", detail: "Match" }],
    },
    ...Array.from({ length: 15 }, (_, i) => ({
      id: "c" + i,
      kind: "paper",
      state: "context",
      title: "MRI study " + i,
      evidence: [{ family: "split", detail: "Context" }],
    })),
  ],
});
const digest = (body: string) => createHash("sha256").update(body).digest("hex");
async function publish(page: Page, baseURL: string, broken = false, legacy = false) {
  const mirror = report.replace("2026-12-23", "2026-12-22");
  const dataBaseUrl = new URL("/separate-data/", baseURL).href;
  await page.route("**/research-monitor/deployment.json*", (r) =>
    r.fulfill({
      json: {
        role: "web",
        paperCount: 17,
        dataBaseUrl,
        ...(legacy ? {} : { integrityReportSha256: digest(mirror) }),
      },
    }),
  );
  await page.route("**/separate-data/deployment.json*", (r) =>
    r.fulfill({ json: { paperCount: 17, integrityReportSha256: digest(report) } }),
  );
  await page.route("**/separate-data/data/integrity-report.json*", (r) =>
    r.fulfill({ body: broken ? mirror : report }),
  );
  await page.route("**/research-monitor/integrity/report.json*", (r) => r.fulfill({ body: mirror }));
}
test("Integrity report is linked from both Folio entry points without overflowing", async ({ page }) => {
  await page.goto("./");
  const link = page.getByRole("link", { name: "Integrity report" });
  await expect(link).toHaveAttribute("href", path);
  for (const width of [1280, 1121, 980, 841, 720, 360]) {
    await page.setViewportSize({ width, height: 780 });
    await expect(link).toBeVisible();
    expect(await page.locator(".siteNav").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
});
test("latest report shows real coverage, searchable evidence and a self-contained export", async ({
  page,
  baseURL,
}) => {
  await publish(page, baseURL!);
  await page.goto(path);
  await expect(page.locator(".eyebrow")).toContainText("2026-12-23");
  await expect(page.locator(".results")).toContainText("原文撤稿 1");
  await expect(page.locator(".results")).toContainText("独立运行对照 0");
  await expect(page.locator("#coverage")).toContainText("11.1%");
  await page.locator(".metric.review a").click();
  await expect(page.locator("#items details")).toHaveCount(2);
  await page.locator(".metric.removed a").click();
  await expect(page.locator("#items details")).toHaveCount(1);
  await page.locator("#clear").click();
  await expect(page.locator("#items details")).toHaveCount(15);
  await page.locator("#next").click();
  await expect(page.locator("#items details")).toHaveCount(3);
  await page.locator("#search").fill("https://doi.org/10.2345/ABC PMID:3344");
  await expect(page.locator("#items details")).toHaveCount(1);
  await page.locator("#items summary").click();
  await expect(page.locator("#items a").first()).toHaveAttribute(
    "href",
    "https://pubmed.ncbi.nlm.nih.gov/3344/",
  );
  await page.locator("#clear").click();
  await page.locator("#kind").selectOption("github");
  await page.locator("#family").selectOption("reference");
  await page.locator("#items summary").click();
  await expect(page.locator("#items")).toContainText("<img src=x>");
  await expect(page.locator("#items img, #items a")).toHaveCount(0);
  await page.locator("#lang").click();
  await expect(page.locator("#items details")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveText("Research integrity report");
  for (const width of [1280, 875, 721, 680, 375, 320]) {
    await page.setViewportSize({ width, height: 820 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const downloaded = page.waitForEvent("download");
  await page.locator("#offline").click();
  const body = await readFile(await (await downloaded).path(), "utf8");
  await page.unrouteAll({ behavior: "wait" });
  await page.route("**/saved-report.html", (r) => r.fulfill({ body, contentType: "text/html" }));
  await page.goto("/saved-report.html");
  await expect(page.locator(".notice")).toContainText("离线报告");
  await expect(page.locator("#items details")).toHaveCount(15);
  await expect(page.locator("#offline")).toHaveCount(0);
});
test("a corrupted live report falls back to the web release, never frozen compatibility data", async ({
  page,
  baseURL,
}) => {
  const reads: string[] = [];
  page.on("request", (r) => reads.push(new URL(r.url()).pathname));
  await publish(page, baseURL!, true);
  await page.goto(path + "?lang=en");
  await expect(page.locator(".notice")).toContainText("verified copy");
  await expect(page.locator(".eyebrow")).toContainText("2026-12-22");
  expect(reads).not.toContain("/research-monitor/data/integrity-report.json");
});
test("an old web release without any verified report never displays zero counts", async ({
  page,
  baseURL,
}) => {
  await publish(page, baseURL!, true, true);
  await page.goto(path);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator(".metrics")).toHaveCount(0);
});
