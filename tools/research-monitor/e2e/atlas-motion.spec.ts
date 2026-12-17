import type { Page } from "@playwright/test";
import { expect, test } from "./test-support";

// Compare the area covered by markers and heat without pinning the fixture
// to a particular study count, palette or screenshot.
function painted(page: Page) {
  return page
    .locator("canvas.overlay")
    .first()
    .evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) count++;
      return count;
    });
}

test.use({ reducedMotion: "reduce" });
test.beforeEach(async ({ page }) => {
  // Disable labels and links to isolate the marker and heat layers.
  await page.goto("/research-monitor/atlas/?layers=");
  await expect.poll(() => painted(page)).toBeGreaterThan(0);
});

test("the globe stays put after drag and resets both position and wheel zoom", async ({ page }) => {
  const map = page.locator(".geography");
  const cursor = page.locator(".telemetry span");
  const zoom = page.locator(".telemetry b");
  const box = (await map.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await expect(cursor).toContainText("°");
  const home = await cursor.innerText();
  await page.mouse.down();
  await page.mouse.move(x + box.width / 8, y, { steps: 6 });
  await page.mouse.up();
  await map.hover();
  await expect
    .poll(async () => {
      const position = await cursor.innerText();
      return position.includes("°") && position !== home;
    })
    .toBe(true);
  const rotated = await cursor.innerText();
  await page.mouse.move(x - 40, y + 20);
  await expect(cursor).not.toHaveText(rotated);
  await map.hover();
  await expect(cursor).toHaveText(rotated);
  await expect(page.locator(".researchPane")).toHaveCount(0);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => parseFloat(await zoom.innerText())).toBeGreaterThan(1);
  await page.getByTitle("Reset view", { exact: true }).click();
  await expect(zoom).toHaveText("1.0×");
  await map.hover();
  await expect(cursor).toHaveText(home);
});

test("flat map draws heat and Enter selects the final query after fast typing", async ({ page }) => {
  await page.getByTitle("Flat map").click();
  await expect(page.getByTitle("Zoom out")).toBeDisabled();
  await page.locator(".geography").hover();
  await expect(page.locator(".telemetry span")).toHaveText(/, -?0\.\d+°$/);
  const markers = await painted(page);
  expect(markers).toBeGreaterThan(0);
  await page.getByTitle("Research density").click();
  await expect(page.getByTitle("Research density")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => painted(page)).toBeGreaterThan(markers);

  await page.keyboard.press("/");
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("boston");
  await search.selectText();
  await search.pressSequentially("beijing");
  await search.press("Enter");
  await expect(page.locator(".scope h2")).toHaveText("Beijing");
  await expect(page.locator(".record.org").first()).toBeVisible();
  await expect(page).toHaveURL(
    ({ searchParams: p }) =>
      p.get("q") === "beijing" && p.get("view") === "map" && p.get("mode") === "heat" && p.has("place"),
  );
  await page.getByTitle("City markers").click();
  await page.getByTitle("Globe").click();
  await expect(page.getByTitle("Globe")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".scope h2")).toHaveText("Beijing");
});

test.describe("two-finger map navigation", () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });
  test("pinch zooms the map without opening a city or scaling the page", async ({ page, context }) => {
    const session = await context.newCDPSession(page);
    const touches = (spread: number) => [
      { id: 1, x: 195 - spread, y: 375 },
      { id: 2, x: 195 + spread, y: 375 },
    ];
    const width = () => page.locator(".geography").evaluate((el: HTMLCanvasElement) => el.width);
    await expect.poll(width).toBe(780);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touches(36) });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touches(82) });
    await expect.poll(width).toBe(390);
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
    await expect.poll(width).toBe(780);
    await expect(page.locator(".geography")).toHaveClass(/zoomed/);
    await expect(page.locator(".researchPane")).toHaveCount(0);
    expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);
  });
});
