import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PublicationIndex } from "../lib/integrity";
import { test, expect, openHome, openLibrary } from "./test-support";

test("cancelling while the publication index loads discards the pending comparison", async ({
  page,
}, info) => {
  const en = info.project.name === "en";
  await openHome(page);
  await openLibrary(page, en);
  const panel = page.getByRole("region", { name: en ? "Information screening" : "信息筛选", exact: true });
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => (release = resolve));
  let requests = 0;
  await page.route("**/deployment.json*", async (route) => {
    requests++;
    await blocked;
    await route.fulfill({ status: 503, body: "unavailable" });
  });
  await panel.getByRole("button", { name: en ? "Information screening" : "信息筛选", exact: true }).click();
  const run = panel.getByRole("button", { name: en ? "Run comparison" : "开始比对", exact: true });
  try {
    expect(requests).toBe(0);
    await run.click();
    await expect.poll(() => requests).toBe(1);
    await panel.getByRole("button", { name: en ? "Cancel comparison" : "取消比对" }).click();
    await expect(run).toBeEnabled();
    const response = page.waitForResponse("**/deployment.json*");
    release();
    await (await response).finished();
    await expect(panel.locator(".screening-result")).toHaveCount(0);
    await run.click();
    await expect(panel.locator(".screening-result").first()).toBeVisible();
  } finally {
    release();
  }
});

test("screening compares selected papers, explains evidence and invalidates changed inputs", async ({
  page,
}, info) => {
  const en = info.project.name === "en";
  await openHome(page);
  await openLibrary(page, en);
  await page
    .getByRole("textbox", { name: en ? "Search papers" : "搜索论文", exact: true })
    .fill("Atlas interactive segmentation");
  await expect(page.locator(".paper-row")).toHaveCount(1);
  const panel = page.getByRole("region", { name: en ? "Information screening" : "信息筛选", exact: true });
  await panel.getByRole("button", { name: en ? "Information screening" : "信息筛选", exact: true }).click();
  const run = panel.getByRole("button", { name: en ? "Run comparison" : "开始比对", exact: true });
  await run.click();
  await expect(panel.locator(".screening-result")).toHaveCount(1);
  await expect(panel.locator(".screening-statuses")).toContainText(
    en ? "Cross-source check incomplete" : "跨源检查未完成",
  );
  const integrity = panel.getByRole("combobox", { name: en ? "Integrity checks" : "论文核查", exact: true });
  await expect(panel.locator(".screening-statuses")).toContainText(en ? "No flags found" : "未触发核查规则");
  await integrity.selectOption("review");
  await expect(panel.locator(".screening-result")).toHaveCount(0);
  await integrity.selectOption("exclude-retracted");
  await expect(panel.locator(".screening-result")).toHaveCount(1);
  await panel.locator("summary").click();
  await expect(panel.locator(".screening-evidence")).toHaveCount(5);
  await expect(panel.locator(".screening-evidence").last().locator("h3")).toHaveText(
    en ? "Integrity checks" : "论文核查",
  );
  await expect(panel.locator("blockquote").first()).toBeVisible();
  await expect(panel.locator(".screening-chain")).toHaveCount(3);
  await expect(panel.locator(".screening-chain > section")).toHaveCount(6);
  await expect(panel.locator(".screening-chain").first()).toContainText(
    en ? "research question/objective" : "研究问题／目标",
  );
  await panel.getByRole("button", { name: en ? "Load source records" : "载入跨源资料", exact: true }).click();
  await expect(panel.locator(".screening-sources")).toContainText(en ? "News loaded" : "资讯 已载入");
  await expect(panel.locator(".screening-result")).toHaveCount(0);
  await run.click();
  await expect(panel.locator(".screening-result")).toHaveCount(1);
  await panel
    .getByRole("combobox", { name: en ? "Cross-source links" : "跨来源关联", exact: true })
    .selectOption("linked");
  await expect(panel.locator(".screening-result")).toHaveCount(1);
  await panel.locator("summary").click();
  await expect(panel.locator(".screening-reference")).not.toHaveCount(0);
  await panel.screenshot({ path: `test-results/information-screening-desktop-${info.project.name}.png` });
  await panel.getByRole("button", { name: "Atlas interactive segmentation", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: en ? "Reset screening filters" : "重置比对筛选" }).click();
  await expect(integrity).toHaveValue("all");
  await panel.getByLabel(en ? "Collection window start (UTC)" : "收录观察起点（UTC）").fill("2020-01-01");
  await expect(panel.locator(".screening-result")).toHaveCount(0);
  await panel.getByLabel(en ? "Record cutoff (UTC)" : "记录截止日（UTC）").fill("2020-01-02");
  await run.click();
  await integrity.selectOption("unknown");
  await expect(panel.locator(".screening-statuses")).toContainText(
    en ? "Insufficient data or unchecked" : "信息不足或未检查",
  );
});

test("source failure remains incomplete and can be retried; mobile layout stays bounded", async ({
  page,
}, info) => {
  const en = info.project.name === "en";
  await page.setViewportSize({ width: 390, height: 844 });
  let fail = true;
  await page.route("**/data/signals-v2/**", (route) =>
    fail ? route.fulfill({ status: 503, body: "unavailable" }) : route.continue(),
  );
  await page.route("**/deployment.json*", (route) => route.fulfill({ status: 503, body: "unavailable" }));
  await openHome(page);
  await openLibrary(page, en);
  const panel = page.getByRole("region", { name: en ? "Information screening" : "信息筛选", exact: true });
  await panel.getByRole("button", { name: en ? "Information screening" : "信息筛选", exact: true }).click();
  await panel.getByRole("button", { name: en ? "Load source records" : "载入跨源资料", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText(
    en ? "Some sources could not load" : "部分来源载入失败",
  );
  await panel.getByRole("button", { name: en ? "Run comparison" : "开始比对", exact: true }).click();
  await expect(panel.locator(".screening-result").first()).toBeVisible();
  await expect(panel).toContainText(en ? "Publication index unavailable" : "出版状态索引暂不可用");
  await expect(panel.locator(".screening-statuses").first()).toContainText(
    en ? "Cross-source check incomplete" : "跨源检查未完成",
  );
  fail = false;
  await panel.getByRole("button", { name: en ? "Load source records" : "载入跨源资料", exact: true }).click();
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(panel.locator(".screening-sources")).toContainText(en ? "News loaded" : "资讯 已载入");
  await panel.getByRole("button", { name: en ? "Run comparison" : "开始比对", exact: true }).click();
  await expect(panel.locator(".screening-result").first()).toBeVisible();
  await panel.locator("summary").first().click();
  const chain = panel.locator(".screening-chain").first();
  await expect(chain).toBeVisible();
  const sides = chain.locator(":scope > section");
  const before = await sides.nth(0).boundingBox();
  const after = await sides.nth(1).boundingBox();
  expect(after!.y).toBeGreaterThanOrEqual(before!.y + before!.height);
  const bounds = await panel.boundingBox();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(391);
  await page.screenshot({
    path: `test-results/information-screening-mobile-${info.project.name}.png`,
    fullPage: true,
  });
});

test("advanced comparison loads the selected edition's verified findings only on demand", async ({
  page,
}, info) => {
  const en = info.project.name === "en";
  const edition = JSON.parse(await readFile(".e2e-dist/data/folio-edition.json", "utf8"));
  const checked = edition.asOf;
  const digest = (text: string) => createHash("sha256").update(text).digest("hex");
  const paper = edition.papers.find((p: { title: string }) => p.title === "Atlas interactive segmentation");
  const evidence = { kind: "image", detail: "Check duplicated figure 2", url: "", review: true };
  const audit: NonNullable<PublicationIndex["screening"]> = {
    checked,
    pubmed: checked,
    threshold: 80,
    retracted: 0,
    withdrawn: 0,
    riskPapers: 0,
    riskProjects: 0,
    figures: 2,
    imagePapers: 1,
    references: 2,
    referencePapers: 1,
    projectReferences: 0,
    metrics: 1,
    artifacts: 0,
    independent: 0,
    projects: 3,
    findings: { "github:demo/test": [{ ...evidence, detail: "Project preview only" }] },
  };
  edition.publicationIndex = { checked, total: 1, events: [], screening: audit };
  const report = {
    schemaVersion: 1,
    checked,
    threshold: 80,
    collectedAt: edition.archive.collectedAt,
    screeningFindings: {
      [paper.id]: ["image", "reference", "repro", "publication"].map((kind) => ({
        ...evidence,
        kind,
        detail: kind + " evidence",
      })),
    },
    records: [{ id: paper.id, evidence: [{ family: "image", detail: "Never inject report cues" }] }],
  };
  const json = JSON.stringify(report);
  edition.integrityReportSha256 = digest(json);
  let reads = 0;
  let served = json;
  await openHome(page);
  await openLibrary(page, en);
  await page.route("**/deployment.json*", (r) =>
    r.fulfill({ json: { folioEditionSha256: digest(JSON.stringify(edition)) } }),
  );
  await page.route("**/folio-edition.json*", (r) => r.fulfill({ body: JSON.stringify(edition) }));
  await page.route("**/data/integrity-report.json*", (r) => {
    reads++;
    expect(new URL(r.request().url()).searchParams.get("v")).toBe(edition.integrityReportSha256);
    return r.fulfill({ body: served });
  });
  await page.getByRole("textbox", { name: en ? "Search papers" : "搜索论文", exact: true }).fill(paper.title);
  const panel = page.getByRole("region", { name: en ? "Information screening" : "信息筛选", exact: true });
  await panel.getByRole("button", { name: en ? "Information screening" : "信息筛选", exact: true }).click();
  const run = panel.getByRole("button", { name: en ? "Run comparison" : "开始比对", exact: true });
  expect(reads).toBe(0);
  await run.click();
  await expect(panel.locator(".screening-result")).toHaveCount(1);
  expect(reads).toBe(1);
  const filter = panel.getByRole("combobox", { name: en ? "Integrity checks" : "论文核查", exact: true });
  for (const k of ["image", "reference", "repro", "all"]) {
    await filter.selectOption(k);
    await expect(panel.locator(".screening-result")).toHaveCount(1);
  }
  await panel.locator("summary").click();
  const findings = panel.locator(".screening-evidence").last();
  for (const k of ["image", "reference", "repro", "publication"])
    await expect(findings).toContainText(k + " evidence");
  await expect(findings).not.toContainText("Never inject");
  await expect(findings).not.toContainText("Project preview");
  // A transport or data validation failure must preserve the notice index.
  for (const broken of ["digest", "date", "shape"]) {
    served =
      broken === "digest"
        ? json + " "
        : JSON.stringify({
            ...report,
            ...(broken === "date"
              ? { checked: "2000-01-01" }
              : { screeningFindings: { bad: [{ kind: "image" }] } }),
          });
    edition.integrityReportSha256 = broken === "digest" ? digest(json) : digest(served);
    await run.click();
    await expect(panel.locator(".screening-result")).toHaveCount(1);
    await expect(panel).toContainText(
      en ? "In-depth evidence could not be verified" : "未能核验本期深度核查证据",
    );
    await expect(panel).toContainText(checked);
    await expect(panel.locator(".screening-statuses")).toContainText(
      en ? "No flags found" : "未触发核查规则",
    );
  }
  const before = reads;
  delete edition.integrityReportSha256;
  audit.findings = { [paper.id]: [evidence] };
  await run.click();
  await expect(panel.locator(".screening-statuses")).toContainText(en ? "Needs review" : "需人工复核");
  expect(reads).toBe(before);
});
