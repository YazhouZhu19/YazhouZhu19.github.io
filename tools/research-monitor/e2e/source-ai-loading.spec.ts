import type { Page } from "@playwright/test";
import { test, expect, advancedUrl, expectNoModelTools } from "./test-support";

const paperManifest = /\/data\/(?:public-papers-v[23]|papers)\.json$/;
for (const kind of ["github", "news"] as const) {
  async function openSourceLibrary(page: Page, en: boolean) {
    await page.goto(advancedUrl(`#/${kind}`));
    const label = kind === "github" ? (en ? "Repository library" : "项目库") : en ? "News library" : "新闻库";
    await page
      .locator(".signals-dashboard-tabs")
      .getByRole("button", { name: new RegExp(`^${label}`) })
      .click();
    if (kind === "news")
      await page.getByRole("checkbox", { name: en ? "Group by event" : "按事件整理", exact: true }).uncheck();
    await expect(page.locator(".signal-card").first()).toBeVisible();
    await expectNoModelTools(page);
  }

  test(`${kind} records remain available when paper links fail and can be retried`, async ({
    page,
  }, info) => {
    const en = info.project.name === "en";
    let unavailable = true;
    await page.route(paperManifest, (route) =>
      unavailable ? route.fulfill({ status: 503, body: "Paper source unavailable" }) : route.continue(),
    );
    await openSourceLibrary(page, en);
    const retry = page.getByRole("button", {
      name: en ? "Paper links could not load. Retry" : "论文关联读取失败，点击重试",
      exact: true,
    });
    await expect(retry).toBeVisible();
    unavailable = false;
    const loaded = page.waitForResponse((response) => paperManifest.test(response.url()) && response.ok());
    await retry.click();
    await loaded;
    await expect(retry).toHaveCount(0);
    await expect(page.getByText(en ? "Loading related papers…" : "正在读取关联论文…")).toHaveCount(0);
    await expect(page.locator(".signal-card").first()).toBeVisible();
    await expectNoModelTools(page);
  });

  test(`${kind} search works while paper links load without downloading an inference bundle`, async ({
    page,
  }, info) => {
    const en = info.project.name === "en";
    let release!: () => void;
    const wait = new Promise<void>((done) => {
      release = done;
    });
    let requests = 0;
    await page.route("**/data/public-papers-v3.json", async (route) => {
      requests++;
      await wait;
      await route.continue();
    });
    try {
      await openSourceLibrary(page, en);
      const status = page.getByText(en ? "Loading related papers…" : "正在读取关联论文…", { exact: true });
      await expect(status).toBeVisible();
      await page.locator(".source-search-controls > summary").click();
      const search = page.getByRole("searchbox", {
        name:
          kind === "github"
            ? en
              ? "Search repositories"
              : "搜索项目"
            : en
              ? "Search announcements"
              : "搜索公开消息",
        exact: true,
      });
      await search.fill("Atlas");
      await expect(page.locator(".signal-card")).toHaveCount(1);
      await expect(page.locator(".signal-card")).toContainText(/atlas/i);
      release();
      await expect(status).toHaveCount(0);
      await expect(search).toHaveValue("Atlas");
      await expect(page.locator(".signal-card")).toHaveCount(1);
      await expectNoModelTools(page);
      expect(requests).toBe(1);
    } finally {
      release();
    }
  });
}
