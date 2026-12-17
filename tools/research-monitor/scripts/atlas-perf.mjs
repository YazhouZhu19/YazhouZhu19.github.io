// Run both production builds with one pinned local edition. The hooks measure
// rAF intervals and JS draw time, excluding asynchronous GPU rasterization.
import { chromium } from "playwright";
import { resolve, sep } from "node:path";
import { strict as assert } from "node:assert";

const root = resolve(process.argv[2] || "dist");
const data = resolve(process.argv[3] || root);
const profile = process.argv[4] || "desktop";
assert(["desktop", "mobile", "retina"].includes(profile));
const viewport = profile === "mobile" ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const dpr = profile === "desktop" ? 1 : 2;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor: dpr, reducedMotion: "no-preference" });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const base = "http://127.0.0.1:4296/research-monitor/";
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/(research-monitor|imaging-folio-data)\//, "");
    if (!["127.0.0.1", "yazhouzhu19.github.io"].includes(url.hostname)) return route.abort();
    const dir = /^deployment\.json$|^data\//.test(path) ? data : root;
    const file = resolve(dir, path.endsWith("/") ? path + "index.html" : path);
    if (!file.startsWith(dir + sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() => {
    const trace = (window.trace = { frames: [], map: 0, plot: 0, first: 0 });
    const raf = requestAnimationFrame.bind(window);
    const paint = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.classList.contains("geography")) trace.map = performance.now();
      if (this.canvas === document.querySelector("canvas.overlay")) trace.plot = performance.now();
      return paint.apply(this, args);
    };
    window.requestAnimationFrame = (fn) =>
      raf((t) => {
        trace.map = trace.plot = 0;
        fn(t);
        if (trace.plot) {
          const end = performance.now();
          trace.first ||= end;
          trace.frames.push({
            t,
            map: trace.map ? trace.plot - trace.map : 0,
            plot: end - trace.plot,
            all: end - (trace.map || trace.plot),
          });
        }
      });
  });
  await page.goto(base + "atlas/");
  await page.waitForFunction(() => window.trace.first > 0);
  await page.waitForTimeout(650);
  const start = await page.evaluate(() => ({
    ready: Math.round(trace.first),
    sync: document.querySelector(".sync").innerText,
    papers: document.querySelector(".stats strong").innerText,
  }));
  assert.equal(start.sync.toLowerCase(), "synced");
  console.log(profile, viewport, dpr, start);
  const x = Math.round(viewport.width * 0.48),
    y = Math.round(viewport.height * 0.48);
  // Keep the input loop inside Chromium to avoid a driver round trip every frame.
  const stats = await page.evaluateHandle(() => async (action, count) => {
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const c = document.querySelector("canvas.geography");
    const { width, height } = c.getBoundingClientRect();
    const trace = window.trace;
    trace.frames.length = 0;
    const intervals = [];
    let prev = await next();
    for (let i = 0; i < count; i++) {
      if (action === "wheel")
        c.dispatchEvent(
          new WheelEvent("wheel", {
            clientX: width * 0.51,
            clientY: height * 0.5,
            deltaY: i < count / 2 ? -12 : 12,
            cancelable: true,
            bubbles: true,
          }),
        );
      else
        c.dispatchEvent(
          new PointerEvent("pointermove", {
            pointerId: 1,
            pointerType: "mouse",
            buttons: 1,
            clientX: width * (0.48 + 0.32 * Math.sin(((i + 1) * Math.PI * 2) / count)),
            clientY: height * (0.48 + 0.13 * Math.sin(((i + 1) * Math.PI * 4) / count)),
            bubbles: true,
          }),
        );
      const t = await next();
      intervals.push(t - prev);
      prev = t;
    }
    await next();
    return { intervals, draws: trace.frames.slice() };
  });
  const percentile = (arr, q) =>
    +arr
      .slice()
      .sort((a, b) => a - b)
      [Math.floor((arr.length - 1) * q)]?.toFixed(2);
  for (const mode of ["globe", "wheel", "heat", "flat"]) {
    if (mode === "heat") await page.getByTitle("Research density").click();
    if (mode === "flat") {
      await page.getByTitle("City markers").click();
      await page.getByTitle("Flat map").click();
    }
    await page.waitForTimeout(300);
    if (mode !== "wheel") {
      await page.mouse.move(x, y);
      await page.mouse.down();
    }
    await stats.evaluate((fn, m) => fn(m, 10), mode);
    const { intervals, draws } = await stats.evaluate((fn, m) => fn(m, 72), mode);
    if (mode !== "wheel") await page.mouse.up();
    assert(draws.length >= 65, "expected repeated actual research layer paints, got " + draws.length);
    const samples = (k) => draws.map((f) => f[k]);
    const fps = (1000 * intervals.length) / intervals.reduce((a, b) => a + b, 0);
    console.log(
      mode,
      JSON.stringify({
        frames: draws.length,
        fps: +fps.toFixed(1),
        p95Frame: percentile(intervals, 0.95),
        medianCPU: percentile(samples("all"), 0.5),
        p95CPU: percentile(samples("all"), 0.95),
        base: percentile(samples("map"), 0.5),
        research: percentile(samples("plot"), 0.5),
      }),
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
