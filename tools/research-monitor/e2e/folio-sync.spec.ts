import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect } from "./test-support";
import type { Page } from "@playwright/test";

const hash = (body: string) => createHash("sha256").update(body).digest("hex");
async function fixture(name: string) {
  return JSON.parse(await readFile(".e2e-dist/data/folio-" + name + ".json", "utf8"));
}

// Serve a publication made after the tab was opened, without modifying the
// fixture directory shared by parallel workers. Both collections share a day.
async function publish(page: Page, kind: "correction" | "older" | "rebuild") {
  const edition = await fixture("edition");
  const news = await fixture("news");
  if (kind !== "rebuild") {
    news[0].title = "Updated imaging report";
    edition.news = news.slice(0, 5);
    edition.hashes.news = hash(JSON.stringify(news));
  }
  edition.generatedAt = new Date(Date.parse(edition.generatedAt) + 2000).toISOString();
  if (kind === "older") edition.archive.collectedAt = "2020-01-01T00:00:00Z";
  const body = JSON.stringify(edition);
  await page.route("**/deployment.json*", (r) => r.fulfill({ json: { folioEditionSha256: hash(body) } }));
  await page.route("**/folio-edition.json*", (r) => r.fulfill({ body, contentType: "application/json" }));
  await page.route("**/folio-news.json*", (r) => r.fulfill({ json: news }));
}
async function poll(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}
test.describe("Folio public sync", () => {
  test("keeps a same-day update visible after changing sections, without clearing an active search", async ({
    page,
  }) => {
    await page.goto("./#/papers");
    await page.locator("#q").fill("Atlas interactive");
    await publish(page, "correction");
    await poll(page);
    await expect(page.locator("#refreshEdition")).toBeVisible();
    await expect(page.locator("#q")).toHaveValue("Atlas interactive");
    await page.locator('nav [data-a="go:analysis"]').click();
    await expect(page.locator("button.tr")).toHaveCount(14);
    await expect(page.locator("#refreshEdition")).toBeVisible();
    await page.locator('[data-a="analysis:time"]').click();
    await page.locator("#refreshEdition").click();
    await expect(page.locator("button.heatrow")).toHaveCount(14);
    await page.locator('nav [data-a="go:news"]').click();
    await expect(page.locator("#main")).toContainText("Updated imaging report");
  });
  test("recovers a newly opened catalog when the server changed between pages", async ({ page }) => {
    await page.goto("./#/analysis");
    await expect(page.locator("button.tr")).toHaveCount(14);
    await publish(page, "correction");
    await page.locator('nav [data-a="go:news"]').click();
    await expect(page.locator("#main")).toContainText("Updated imaging report");
    await expect(page).toHaveURL(/#\/news$/);
  });
  test("does not refetch an unchanged edition and avoids prompting for a rebuild or older archive", async ({
    page,
  }) => {
    const editions: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("folio-edition.json")) editions.push(r.url());
    });
    await page.goto("./#/analysis/main/0");
    await expect(page.locator("#periods")).toBeVisible();
    const revalidated = page.waitForResponse((r) => r.url().includes("deployment.json"));
    await poll(page);
    await revalidated;
    await page.waitForLoadState("networkidle");
    expect(editions).toHaveLength(1);
    for (const variant of ["rebuild", "older"] as const) {
      await publish(page, variant);
      const refreshed = page.waitForResponse((r) => r.url().includes("folio-edition.json"));
      await poll(page);
      await refreshed;
      await page.waitForLoadState("networkidle");
      await expect(page.locator("#refreshEdition")).toHaveCount(0);
    }
  });
  test("retries stale catalog bytes once and only displays verified results", async ({ page }) => {
    let attempts = 0;
    await page.route("**/folio-papers.json*", (r) =>
      ++attempts === 1 ? r.fulfill({ json: [{ title: "stale" }] }) : r.continue(),
    );
    await page.goto("./#/papers");
    await expect(page.locator("#main")).toContainText("Atlas interactive");
    expect(attempts).toBe(2);
  });
});
