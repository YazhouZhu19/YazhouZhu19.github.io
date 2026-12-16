import { test, expect } from "./test-support";
import AxeBuilder from "@axe-core/playwright";

test.describe("Folio public", () => {
  test("opens an English edition without loading full catalogs or advanced modules", async ({ page }) => {
    const urls: string[] = [];
    page.on("request", (r) => urls.push(new URL(r.url()).pathname));
    await page.goto("./");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("abdominal segmentation");
    await expect(page.locator(".bulletin").first()).toContainText("Atlas imaging benchmark");
    expect(
      urls.filter((u) =>
        /folio-(papers|news|github)\.json|advanced-|vendor-react|signals-v2|public-papers|analysis-bootstrap/.test(
          u,
        ),
      ),
    ).toEqual([]);
    expect(urls.filter((u) => u.endsWith("folio-edition.json"))).toHaveLength(1);
    await page.getByLabel("Next feature").click();
    await expect(page.locator("h1")).toContainText("brain segmentation");
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target).slice(0, 3)])).toEqual([]);
    await page.getByLabel("Data sources", { exact: true }).first().click();
    await expect(page.getByRole("dialog")).toContainText("10 distinct core papers from 12");
  });
  test("compares live directions, dated topic checks, timeline and archive", async ({ page }) => {
    await page.goto("./#/analysis");
    await expect(page.locator(".tr[data-a]")).toHaveCount(14);
    await page.locator('[data-a="status:pass"]').click();
    await expect(page.locator(".tr[data-a]")).toHaveCount(3);
    await page.locator('[data-a="analysis:time"]').click();
    await expect(page.locator("button.heatrow")).toHaveCount(14);
    await page.locator('[data-a="analysis:prior"]').click();
    await expect(page.locator("#main")).toContainText("17 November 2026");
    await page.locator('[data-a="analysis:main"]').click();
    await expect(page.locator(".mrank[data-a]")).toHaveCount(1);
    await expect(page.locator("#profile")).toContainText("Segmentation");
    await expect(page.locator("#periods")).not.toContainText(/NaN|Infinity/);
    await page.locator('[data-a="profile:segmentation"]').click();
    await expect(page.getByRole("dialog")).toContainText("Atlas interactive segmentation");
    await page.getByText("Browse related papers").click();
    await expect(page.locator("#dir")).toHaveValue("segmentation");
  });
  test("loads the correct abstract, keeps a bookmark on reload and protects existing notes", async ({
    page,
  }) => {
    await page.goto("./#/papers/library");
    await page.locator("#q").fill("Atlas interactive");
    await page.locator("#main .feeditem h3 button").first().click();
    await expect(page.locator("#abstractText")).toContainText("deep learning");
    await page.getByRole("dialog").getByLabel("Save item").click();
    await expect(page.locator("#savedNr")).toHaveText("1");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Saved 1", exact: true }).click();
    await page.reload();
    await expect(page.locator("#main .feeditem")).toContainText("Atlas interactive");
    const key = "medical-research-monitor:personal:v1";
    const snapshot = await page.evaluate((k) => {
      const saved = JSON.parse(localStorage.getItem(k)!);
      saved.collections[0].note = "Keep this annotation";
      localStorage.setItem(k, JSON.stringify(saved));
      return saved;
    }, key);
    await page.reload();
    await page.getByLabel("Remove from saved").click();
    await expect(page.getByRole("dialog")).toContainText("notes or a reading status");
    expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key)).toEqual(snapshot);
  });
  test("searches across sections, opens mobile lists and retains full archive access", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("./#/github");
    await expect(page.locator("#main .feeditem").first()).toBeVisible();
    await expect(page.getByText("Full archive and filters")).toHaveAttribute(
      "href",
      /workspace=advanced#\/github/,
    );
    await page.locator('[data-a="go:news"]').click();
    await expect(page.locator("#main")).toContainText("Atlas imaging benchmark");
    await page.locator('[data-a="go:authors"]').click();
    await expect(page.locator("#main")).toContainText("Alex Example");
    await page.keyboard.press("/");
    await page.locator("#global").fill("Atlas interactive");
    await page.locator("#matches").getByText("Atlas interactive segmentation").first().click();
    await expect(page.locator("#abstractText")).toContainText("deep learning");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
  test("refuses catalogs from a different edition and offers recovery", async ({ page }) => {
    await page.route("**/folio-papers.json*", (route) => route.fulfill({ json: [{ title: "unverified" }] }));
    await page.goto("./#/papers");
    await expect(page.locator("#main")).toContainText("Reload edition");
    await expect(page.locator("#main")).not.toContainText("unverified");
    await page.unroute("**/folio-papers.json*");
    await page.getByText("Reload edition").click();
    await expect(page.locator("#main")).toContainText("Atlas interactive");
  });
});
