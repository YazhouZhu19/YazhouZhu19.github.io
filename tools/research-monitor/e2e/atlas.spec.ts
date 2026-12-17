import { test, expect } from "./test-support";
import { createHash } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";

test.describe("Research Atlas", () => {
  test.use({ reducedMotion: "reduce" });
  test("Folio defers the atlas, which opens independently with the matching publications", async ({
    page,
  }) => {
    const urls: string[] = [];
    page.on("request", (r) => urls.push(r.url()));
    await page.goto("./");
    const go = page.getByRole("link", { name: "Research Atlas" });
    await expect(go).toBeVisible();
    expect(urls.some((u) => /atlas-(data|map)\//.test(u))).toBe(false);
    await go.click();
    await page.getByTitle("Show explorer").first().click();
    await expect(page.locator(".city").first()).toBeVisible();
    await expect(page.locator(".scope h2")).toHaveText("Worldwide");
    const issues = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(issues.violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)])).toEqual([]);
    await page.locator(".city").first().click();
    await page.locator(".tabs").getByText("Links").click();
    await page.locator(".record.org").first().click();
    await expect(page.locator(".scope")).toContainText("Shared publications");
    await page.locator(".record").first().click();
    await expect(page.locator(".sourceLink")).toHaveAttribute("href", /^https:\/\//);
    await expect(page.locator(".credit").first()).toBeVisible();
    await page.getByTitle("Clear selection").click();
    await page.getByRole("button", { name: "Teams", exact: true }).click();
    await page.locator(".record").first().click();
    await expect(page.locator(".members")).toBeVisible();
    expect(await page.locator(".record").count()).toBeGreaterThanOrEqual(2);
    await page.getByRole("link", { name: "Back to Folio" }).click();
    await expect(page.locator(".atlasEntry")).toBeVisible();
  });

  test("search, map layers, directions and publication filters persist on reload", async ({ page }) => {
    await page.goto("/research-monitor/atlas/");
    await expect(page.locator(".geography")).toBeVisible();
    await page.keyboard.press("/");
    await page.getByRole("searchbox").fill("beijing");
    await page.locator(".rail [title='Map layers']").click();
    await page.getByLabel("Research direction").selectOption("segmentation");
    await page.getByRole("switch", { name: "City labels" }).click();
    await page.locator(".dock [title='Publication timeline']").click();
    await page.getByRole("button", { name: "90D" }).click();
    await page.locator(".dock [title='Publication timeline']").click();
    await page.getByTitle("Flat map").click();
    await page.locator(".city").first().click();
    await page.reload();
    await expect(page.locator(".scope h2")).toContainText(/Beijing/i);
    await expect(page.getByTitle("Flat map")).toHaveAttribute("aria-pressed", "true");
    await page.locator(".rail [title='Map layers']").click();
    await expect(page.getByRole("switch", { name: "City labels" })).toHaveAttribute("aria-checked", "false");
    await expect(page.getByLabel("Research direction")).toHaveValue("segmentation");
    await page.locator(".tabs").getByText("Links").click();
    await page.locator(".record.org").first().click();
    await expect(page.locator(".record").first()).toBeVisible();
    await page.locator(".resetFilters").click();
    await page.locator(".dock [title='Publication timeline']").click();
    await page.getByTitle("Play monthly timeline").click();
    await expect(page.locator(".chart button").nth(1)).toHaveAttribute("aria-pressed", "true");
    await page.getByTitle("Pause timeline").click();
    await page.getByRole("searchbox").fill("no-matching-city-qwerty-00000");
    await expect(page.locator(".empty")).toBeVisible();
    await page.locator(".noData button").click();
    await expect(page.locator(".city").first()).toBeVisible();
  });

  test("an open map advances with Folio, rejects a corrupt update and resumes on a valid same-day release", async ({
    page,
  }) => {
    const hash = (text: string) => createHash("sha256").update(text).digest("hex");
    let rev = 1,
      broken = false,
      downloads = 0;
    const edition = () => ({
      generatedAt: "2026-12-17T10:0" + rev + ":00Z",
      asOf: "2026-12-17",
      counts: { papers: rev },
    });
    const folio = () => hash(JSON.stringify(edition()));
    const data = () =>
      JSON.stringify({
        ...edition(),
        total: rev,
        folioEditionSha256: folio(),
        schema: "folio-atlas-v1",
        cities: [{ name: "London", country: "United Kingdom", lat: 51.5, lon: -0.12 }],
        institutions: [{ name: "UCL", city: 0 }],
        papers: Array.from({ length: rev }, (_, i) => ({
          id: "sample" + i,
          title: "Update " + i,
          source: "Test",
          date: "2026-12-10",
          url: "https://example.org/",
          directions: [],
          groups: [{ institution: 0, authors: ["Test Researcher"] }],
        })),
      });
    await page.route("**/deployment.json?atlas=*", (r) =>
      r.fulfill({ json: { atlasSha256: hash(data()), folioEditionSha256: folio() } }),
    );
    await page.route("**/data/folio-edition.json?*", (r) => r.fulfill({ json: edition() }));
    await page.route("**/data/atlas-index.json?*", (r) => {
      downloads++;
      return r.fulfill({ body: broken ? "{}" : data() });
    });
    await page.goto("/research-monitor/atlas/?q=london");
    await expect(page.locator(".sync")).toHaveText("Synced");
    await expect(page.locator(".stats strong")).toHaveText("1");
    await page.locator(".sync").click();
    await expect(page.locator(".sync")).toHaveText("Synced");
    expect(downloads).toBe(1);
    rev = 2;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.locator(".stats strong")).toHaveText("2");
    await expect(page.getByRole("searchbox")).toHaveValue("london");
    rev = 3;
    broken = true;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.locator(".sync")).toHaveText("Retry");
    await expect(page.locator(".stats strong")).toHaveText("2");
    broken = false;
    await page.locator(".sync").click();
    await expect(page.locator(".stats strong")).toHaveText("3");
    rev = 1;
    await page.locator(".sync").click();
    await expect(page.locator(".sync")).toHaveText("Retry");
    await expect(page.locator(".stats strong")).toHaveText("3");
  });

  test("mobile can select a map metric and reach its institution and team evidence", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/research-monitor/atlas/");
    await page.locator(".mobile [title='Map layers']").click();
    await page.locator(".metric").filter({ hasText: "Teams" }).click();
    await page.locator(".city").first().click();
    await page.locator(".record").first().click();
    await expect(page.locator(".scope h2")).toHaveText("Coauthor group");
    await page.locator(".scope button.textLink").last().click();
    await expect(page.locator(".record").first()).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  });
});
