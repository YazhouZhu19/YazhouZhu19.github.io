import { test as base, expect, type Page } from "@playwright/test";

export const test = base.extend<{ offlineOnly: void }>({
  offlineOnly: [
    async ({ context, baseURL }, use) => {
      const blocked: string[] = [];
      const errors: string[] = [];
      const origin = new URL(baseURL!).origin;
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin === origin) await route.continue();
        else {
          blocked.push(url.href);
          await route.abort("blockedbyclient");
        }
      });
      context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
      await use();
      expect(blocked, "No browser request may leave the local fixture server").toEqual([]);
      expect(errors, "No uncaught application error").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

// The default entry is Imaging Folio. Keep filter state in the hash and workspace selection in the query.
export function advancedUrl(hash = "") {
  return `./?workspace=advanced${hash}`;
}

export async function openHome(page: Page) {
  await page.goto(advancedUrl());
  await expect(page.locator(".dash-metric")).toHaveCount(4);
  await expect(page.locator(".dash-metric-primary strong")).toHaveText(/[1-9]/);
}
export async function openLibrary(page: Page, en: boolean) {
  await page.getByRole("button", { name: en ? /^Paper library/ : /^论文库/ }).click();
  await expect(
    page.getByRole("textbox", { name: en ? "Search papers" : "搜索论文", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".paper-row").first()).toBeVisible();
}
export const navLabels = (en: boolean) =>
  en
    ? ["Paper insights", "Open-source insights", "Frontier updates", "Analysis", "PI / Teams"]
    : ["论文洞察", "开源洞察", "前沿动态", "分析", "PI / 团队"];

export async function mainView(page: Page, en: boolean, index: number) {
  await page
    .locator(".workspace-main-nav")
    .getByRole("button", { name: navLabels(en)[index], exact: true })
    .click();
  const markers = [
    ".research-dashboard",
    ".github-dashboard-summary",
    ".news-dashboard-summary",
    ".integrated-analysis",
    ".team-foresight",
  ];
  await expect(page.locator(markers[index])).toBeVisible();
}

export async function expectNoModelTools(page: Page) {
  await expect(
    page.locator(".ai-model-settings, .ai-research-panel, .ai-result, .signals-analysis"),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /Analyze these results|分析当前结果|Analyze with free AI|免费 AI 分析|View assessment|查看研判|Save and assess|保存并分析/,
    }),
  ).toHaveCount(0);
  const bundles = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) =>
        /\/assets\/(?:ai-(?:research-panel|worker|client|models)|web-?llm|mlc-ai)-/i.test(url),
      ),
  );
  expect(bundles).toEqual([]);
}
