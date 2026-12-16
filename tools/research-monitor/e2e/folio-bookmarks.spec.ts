import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { test, expect } from "./test-support";

const storageKey = "folio-v1-saved";
const hash = (body: string) => createHash("sha256").update(body).digest("hex");
const bookmarks = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "[]") as string[], storageKey);

async function fixture(name: string) {
  return JSON.parse(await readFile(`.e2e-dist/data/folio-${name}.json`, "utf8"));
}

// Route the edition and its catalogs together so no worker needs to mutate shared fixtures.
async function publish(page: Page, news: unknown[], repos: unknown[], revision = 1) {
  const edition = await fixture("edition");
  edition.generatedAt = new Date(Date.parse(edition.generatedAt) + revision * 1000).toISOString();
  for (const [kind, rows] of Object.entries({ news, repos })) {
    const body = JSON.stringify(rows);
    edition[kind] = rows.slice(0, 5);
    edition.hashes[kind] = hash(body);
    edition.counts[kind] = rows.length;
    const name = kind === "repos" ? "github" : "news";
    await page.route(`**/folio-${name}.json*`, (r) => r.fulfill({ body, contentType: "application/json" }));
  }
  const body = JSON.stringify(edition);
  await page.route("**/deployment.json*", (r) => r.fulfill({ json: { folioEditionSha256: hash(body) } }));
  await page.route("**/folio-edition.json*", (r) => r.fulfill({ body, contentType: "application/json" }));
}

const article = (page: Page, title: string) => page.locator("#main article").filter({ hasText: title });

test.describe("Folio public bookmarks", () => {
  test("migrates a legacy URL to its last matching story in the complete catalog", async ({ page }) => {
    const [first] = await fixture("news");
    const news = Array.from({ length: 6 }, (_, i) => ({
      ...first,
      id: `news:legacy-${i}`,
      title: `Imaging study ${i}`,
      url: i === 0 || i === 5 ? first.url : `https://example.org/news/other-${i}`,
    }));
    await publish(page, news, await fixture("github"));
    await page.addInitScript(
      ({ key, url }) => {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(["n_" + url]));
      },
      { key: storageKey, url: first.url },
    );
    await page.goto("./#/saved");
    await expect(page.locator("#main")).toContainText(news[5].title);
    await expect(page.locator("#main")).not.toContainText(news[0].title);
    expect(await bookmarks(page)).toEqual(["n_" + news[5].id]);
    await page.reload();
    await expect(page.locator("#savedNr")).toHaveText("1");
    await expect(article(page, news[5].title)).toBeVisible();
  });

  test("keeps two stories sharing a URL independent when one receives a new link", async ({ page }) => {
    const news = await fixture("news");
    const repos = await fixture("github");
    news[1].url = news[0].url;
    await publish(page, news, repos);
    await page.goto("./#/news");
    for (const item of news.slice(0, 2)) {
      await article(page, item.title).getByRole("button", { name: "Save item" }).click();
    }
    await expect(page.locator("#savedNr")).toHaveText("2");
    expect(await bookmarks(page)).toEqual(["n_" + news[0].id, "n_" + news[1].id]);
    await page.locator('[data-a="go:saved"]').click();
    await expect(page.locator("#main article")).toHaveCount(2);

    news[0].url = "https://example.org/publisher/revised";
    await publish(page, news, repos, 2);
    await page.reload();
    for (const item of news.slice(0, 2)) {
      await expect(article(page, item.title).getByRole("link", { name: /Full story/ })).toHaveAttribute(
        "href",
        item.url,
      );
    }
    await article(page, news[0].title)
      .getByRole("button", { name: /Remove/i })
      .click();
    await expect(page.locator("#savedNr")).toHaveText("1");
    await expect(article(page, news[1].title)).toBeVisible();
    expect(await bookmarks(page)).toEqual(["n_" + news[1].id]);
  });

  test("shows, exports and removes a saved project after it rotates out of the 320 selections", async ({
    page,
  }) => {
    const news = await fixture("news");
    const [project] = await fixture("github");
    const alternatives = Array.from({ length: 320 }, (_, i) => ({
      ...project,
      key: `imaging-lab/tool-${i}`,
      url: `https://github.com/imaging-lab/tool-${i}`,
      stars: 100,
    }));
    await publish(page, news, [project, ...alternatives.slice(1)]);
    await page.goto("./#/open");
    await article(page, project.key).getByRole("button", { name: "Save item" }).click();
    await page.locator('[data-a="go:saved"]').click();
    await expect(article(page, project.key)).toBeVisible();
    await publish(page, news, alternatives, 2);
    await page.reload();
    await expect(page.locator("#main")).toContainText(project.key);
    await expect(page.locator("#savedNr")).toHaveText("1");
    expect(await bookmarks(page)).toEqual(["g_" + project.key]);

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export list" }).click();
    const csv = await readFile(await (await download).path(), "utf8");
    expect(csv).toContain(project.key);
    await page
      .locator("#main")
      .getByRole("button", { name: /Remove/i })
      .click();
    await expect(page.locator("#savedNr")).toHaveText("0");
    expect(await bookmarks(page)).toEqual([]);
    await page.reload();
    await expect(page.locator("#main")).toContainText("Nothing saved here yet");
  });
});
