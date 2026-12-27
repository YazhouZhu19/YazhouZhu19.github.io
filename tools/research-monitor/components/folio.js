import "../styles/folio.css";
import { loadFolio, loadEdition, editionChanged } from "../lib/folio-client";
import { startManifestPolling } from "../lib/manifest-polling";
import { comparisonBounds, compareSource } from "../lib/analysis-comparison";

const $ = (s) => document.getElementById(s);
const workspace = (route = "", label = "Advanced workspace") =>
  `<a class="link" href="${import.meta.env.BASE_URL}?workspace=advanced#/${route}">${label} ↗</a>`;
async function start() {
  $("main").innerHTML = '<p class="space mute" role="status">Loading Imaging Folio…</p>';
  try {
    const data = await loadFolio();
    await mount(data);
  } catch (error) {
    console.error("Could not load Imaging Folio", error);
    $("main").innerHTML =
      `<h1 class="space">Imaging Folio</h1><p class="mt">The current edition is unavailable. Please try again.</p><div class="actionbar"><button class="btn primary" id="retry">Try again</button><a class="link" href="${import.meta.env.BASE_URL}?workspace=advanced">Advanced workspace</a><a class="link" href="${import.meta.env.BASE_URL}atlas/">Research Atlas</a></div>`;
    $("retry").onclick = () => location.reload();
  }
}
async function mount({ client, review: R, prior }) {
  const D = { ...client.edition, prior },
    P = D.papers,
    G = D.repos,
    N = D.news,
    M = D.directions;
  const bounds = comparisonBounds(D.asOf);
  const shortDate = (day) =>
    new Date(day).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const date = shortDate(D.asOf);
  const startDate = shortDate(D.windowStart);
  const monthKeys = M[0].monthKeys;

  const E = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  const num = (x) => Number(x).toLocaleString("en-US"),
    pad = (x) => ("0" + x).slice(-2),
    pct = (x) => (x * 100).toFixed(1) + "%",
    lower = (x) => String(x || "").toLowerCase();
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    pretty = (d) =>
      d?.length === 10
        ? `${months[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(-2))}, ${d.slice(0, 4)}`
        : E(d || "Undated");
  const icons = {
    arrow: "M4 12h16m-6-6 6 6-6 6",
    left: "M20 12H4m6-6-6 6 6 6",
    ext: "M5 19 19 5M7 5h12v12",
    search: "M16 16l5 5M18 10a8 8 0 1 1-16 0a8 8 0 1 1 16 0",
    book: "M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1z",
    source: "M3 6a9 3.4 0 1 0 18 0a9 3.4 0 1 0-18 0v12a9 3.4 0 0 0 18 0V6M3 12a9 3.4 0 0 0 18 0",
    calendar: "M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1M7 3v4m10-4v4M3 10h18",
    close: "M5 5l14 14M5 19 19 5",
    check: "M5 12l4.5 4.5L19 7",
    star: "M12 2l3.1 6.6L22 10l-5 4.9 1.1 7.1L12 18.5 5.9 22 7 14.9 2 10l6.9-1.4z",
    fork: "M5 6a2 2 0 1 0 0-4 2 2 0 1 0 0 4m14 0a2 2 0 1 0 0-4 2 2 0 1 0 0 4M5 6v3q0 3 7 3t7-3V6m-7 6v6m0 4a2 2 0 1 0 0-4 2 2 0 1 0 0 4",
    info: "M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18m0-10v5m0-9v.4",
    down: "M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5",
    plus: "M4 12h16M12 4v16",
  };
  const I = (name, size = 16, filled = false) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="${name === "check" ? 2.5 : 1.7}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
  const external = (url, label, cls = "") =>
    /^https:\/\//.test(url)
      ? `<a href="${E(url)}" class="${cls}" target="_blank" rel="noopener noreferrer">${E(label)}&nbsp;${I("ext", 14)}</a>`
      : E(label);
  const btn = (action, txt, css = "btn", icon = "") =>
    `<button data-a="${E(action)}" class="${css}">${txt}${icon ? I(icon) : ""}</button>`;
  const ib = (action, icon, label, cls = "", fill = false) =>
    `<button class="icon ${cls}" data-a="${E(action)}" title="${E(label)}" aria-label="${E(label)}">${I(icon, 17, fill)}</button>`;
  const stats = (items) =>
    `<div class="stats">${items.map(([v, t]) => `<div><strong>${v}</strong><small>${t}</small></div>`).join("")}</div>`;
  const search = (id, v, ph) =>
    `<label class="query">${I("search", 17)}<input type="search" id="${id}" placeholder="${E(ph)}" aria-label="${E(ph)}" value="${E(v)}"></label>`;
  const select = (id, value, list, label) =>
    `<select id="${id}" aria-label="${E(label)}">${list
      .map((e) => {
        const [k, n] = Array.isArray(e) ? e : [e, e];
        return `<option value="${E(k)}" ${String(k) === String(value) ? "selected" : ""}>${E(n)}</option>`;
      })
      .join("")}</select>`;
  const menu = (act, key, list, cls = "seg") =>
    `<div class="${cls}">${list.map(([value, n, nr]) => `<button data-a="${act}:${value}" class="${value == key ? "on" : ""}" aria-pressed="${value == key}">${n}${nr != null ? " <small>" + nr + "</small>" : ""}</button>`).join("")}</div>`;
  const title = (heading, body, side = "") =>
    `<div class="pagehead"><div><h1>${heading}</h1><p>${body}</p></div>${side}</div>`;
  const st = (t, action = "", label = "Explore") =>
    `<div class="sectiontitle"><h2>${t}</h2>${action ? btn(action, label, "link", "arrow") : ""}</div>`;
  const empty = (label = "No matching records", help = "Try a different search or clear your filters.") =>
    `<div class="nothing"><h3>${label}</h3>${help}</div>`;
  const names = {
    segmentation: "Segmentation",
    diagnosis: "Detection & diagnosis",
    prediction: "Quantitative imaging",
    reconstruction: "Reconstruction",
    foundation: "Foundation models",
    registration: "Registration",
    generation: "Image synthesis",
  };
  const shortM = M.map((d) => names[d.id] || E(d.name));
  const monthName = (k) => months[Number(k.slice(-2)) - 1];
  const span = monthName(monthKeys[0]) + " – " + monthName(monthKeys.at(-1));
  const kinds = { paper: "Papers", github: "Repositories", news: "News" };
  const areas = {
    brain: "Brain",
    chest: "Chest",
    cardiac: "Cardiac",
    pathology: "Pathology",
    retina: "Retina",
    breast: "Breast",
    abdominal: "Abdomen",
  };
  const nav = {
    home: "Overview",
    papers: "Papers",
    open: "Open Source",
    news: "News",
    analysis: "Analysis",
    authors: "Researchers",
  };
  const flags = [
    "Niche share",
    "Multi-year papers",
    "Research logic",
    "Dataset growth",
    "Code maintenance",
    "Same-paper link",
  ];
  const order = [5, 4, 3, 11, 1, 10, 8, 2, 6, 9, 12, 13, 14, 7].map((id) => R[id - 1]);
  const S = {
    view: "home",
    slide: 0,
    analysis: "review",
    topic: 5,
    main: 0,
    ms: "paper",
    status: "all",
    needle: "",
    sort: "rank",
    metric: 0,
    saved: "all",
    dialogTab: "study",
    qfilter: "",
  };
  const state = {
    papers: { q: "", dir: "", area: "", source: "", period: "", integrity: "", sort: "new" },
    open: { q: "", topic: "", lang: "", sort: "stars" },
    news: { q: "", source: "", topic: "", sort: "new" },
    authors: { q: "", dir: "", sort: "count", only: false },
    evidence: { q: "", year: "", logic: false },
  };
  const pages = { papers: 1, open: 1, news: 1, authors: 1, evidence: 1, saved: 1 };
  const section = () => R[S.topic - 1],
    calYears = Array.from({ length: 12 }, (_, i) => String(i + 2015)),
    mainstream = M.filter((d) => d.mainstream);
  const topic = (r) => r.n[0] + " · " + r.n[1],
    passing = (r) => r.flags.filter(Boolean).length,
    approved = (v) => !!(v.history && v.linked.length),
    keypaper = (r, k) => r.papers.find((p) => p.key === k);
  const tag = (ok) =>
    `<span class="tag ${ok ? "" : "wait"}"><b></b>${ok ? "Sufficient evidence" : "Needs evidence"}</span>`;
  const uList = (a) => [...new Set(a.filter(Boolean))].sort((a, b) => a.localeCompare(b, "en"));
  const entity = { p: P, g: G, n: N, r: R },
    entities = Object.entries(entity);
  const entityMap = new Map(),
    allAuthors = new Map();
  // Distinct news records can share a URL, and enrichment can replace it.
  const idFor = (kind, x) => kind + "_" + (kind === "g" ? x.key : x.id);
  const authors = [];
  let ranked = [];
  const loaded = new Set();
  const catalog = { papers: P, repos: G, news: N };
  function index() {
    entityMap.clear();
    authors.length = 0;
    allAuthors.clear();
    for (const [kind, arr] of entities)
      for (const [i, x] of arr.entries()) {
        x.i = i;
        x.kind = kind;
        x.uid = idFor(kind, x);
        entityMap.set(x.uid, x);
      }

    for (const p of P)
      for (const name of new Set(p.authors)) {
        if (!name.trim()) continue;
        if (!allAuthors.has(name)) {
          const x = { name, docs: [], i: authors.length };
          allAuthors.set(name, x);
          authors.push(x);
        }
        allAuthors.get(name).docs.push(p);
      }
    ranked = authors
      .slice()
      .sort((a, b) => b.docs.length - a.docs.length || a.name.localeCompare(b.name, "en"));
  }
  index();
  async function ensure(keys) {
    const need = keys.filter((k) => !loaded.has(k));
    if (!need.length) return;
    const rows = await Promise.all(need.map((k) => client.catalog(k)));
    for (const [i, key] of need.entries()) {
      if (loaded.has(key)) continue;
      const list = catalog[key];
      list.length = 0;
      for (const item of rows[i]) list.push(item);
      loaded.add(key);
    }
    index();
    reconcile();
  }
  function forView(view) {
    if (view === "papers" || view === "authors") return ["papers"];
    if (view === "open") return ["repos"];
    if (view === "news") return ["news"];
    if (view === "saved")
      return [
        ["p_", "papers"],
        ["g_", "repos"],
        ["n_", "news"],
      ]
        .filter(([prefix]) => [...saved].some((key) => key.startsWith(prefix)))
        .map(([, key]) => key);
    return [];
  }

  let persistent = true;
  function savedSet(k) {
    try {
      return new Set(JSON.parse(localStorage.getItem("folio-v1-" + k) || "[]"));
    } catch {
      persistent = false;
      return new Set();
    }
  }
  let saved = savedSet("saved"),
    following = savedSet("follow");
  let collection = new Set();
  function reconcile() {
    // The old URL index selected the last match. Never resolve a legacy key
    // from the five homepage examples or discard an unrecognized bookmark.
    if (loaded.has("news") && [...saved].some((k) => k.startsWith("n_https://"))) {
      const old = new Map(N.map((item) => ["n_" + item.url, item.uid]));
      if ([...saved].some((key) => old.has(key))) {
        saved = new Set([...saved].map((key) => old.get(key) ?? key));
        sync();
      }
    }
    for (const k of saved) if (k.startsWith("p_")) saved.delete(k);
    const ids = new Set(collection);
    for (const p of P) {
      if (!p.paperIds.some((id) => ids.has(id))) continue;
      saved.add(p.uid);
      p.paperIds.forEach((id) => ids.delete(id));
    }
    for (const id of ids) saved.add("p_" + id);
  }
  async function readCollection() {
    try {
      if (localStorage.getItem("medical-research-monitor:personal:v1")) {
        const { api } = await import("../lib/local-api");
        collection = new Set((await api("/api/collections")).collections.map((row) => row.paperId));
      } else collection.clear();
      reconcile();
    } catch {
      persistent = false;
    }
  }
  await readCollection();
  function sync() {
    try {
      localStorage.setItem("folio-v1-saved", JSON.stringify([...saved].filter((k) => !k.startsWith("p_"))));
      localStorage.setItem("folio-v1-follow", JSON.stringify([...following]));
    } catch {
      persistent = false;
    }
  }
  let timer;
  function notify(text) {
    const t = $("toast");
    clearTimeout(timer);
    ($("modal").open ? $("modal") : document.body).append(t);
    t.textContent = text;
    t.hidden = false;
    timer = setTimeout(() => (t.hidden = true), 2400);
  }
  const mark = (x) =>
    ib(
      "save:" + x.kind + ":" + x.i,
      "book",
      saved.has(x.uid) ? "Remove from saved" : "Save item",
      saved.has(x.uid) ? "marked" : "nob",
      saved.has(x.uid),
    );
  async function save(kind, i) {
    const x = entity[kind][i],
      add = !saved.has(x.uid);
    if (kind === "p") {
      try {
        const { toggleFolioPaper } = await import("../lib/local-api");
        if (!toggleFolioPaper(x.paperIds, add)) {
          show(
            "Saved paper",
            `<p>This paper has notes or a reading status. Manage it in your full collection to keep those details safe.</p><div class="actionbar">${workspace("saved", "Manage saved papers")}</div>`,
          );
          return;
        }
        await readCollection();
      } catch {
        return notify("Could not change this bookmark. Check browser storage.");
      }
    } else if (add) saved.add(x.uid);
    else saved.delete(x.uid);
    sync();
    document
      .querySelectorAll('[data-a="save:' + kind + ":" + i + '"]')
      .forEach((e) => (e.outerHTML = mark(x)));
    $("savedNr").textContent = saved.size;
    if (S.view === "saved") render(false);
    notify((add ? "Saved" : "Removed from saved") + (persistent ? "" : " for this session"));
  }
  const logo = () =>
    `<button class="brand" data-a="go:home" aria-label="Imaging Folio home"><svg aria-hidden="true" viewBox="0 0 42 42" width="43" height="43"><path d="M2 28 21 18 40 28 21 38Z" fill="currentColor" opacity=".42"/><path d="M2 21 21 11 40 21 21 31Z" stroke="var(--paper)" stroke-width="1.5" fill="currentColor" opacity=".8"/><path d="M2 14 21 4 40 14 21 24Z" stroke="var(--paper)" stroke-width="1.4" fill="currentColor"/><path d="M13 14 21 10 29 14 21 18Z" fill="none" stroke="var(--paper)" stroke-width="1.55"/></svg><span>Imaging <em>Folio</em></span></button>`;
  function mast() {
    const refresh = $("refreshEdition");
    $("mast").innerHTML =
      `<div class="masthead line between"><div class="line">${logo()}<div class="strap">Medical Image Analysis<br>Research Observatory</div></div>
 <div class="utilities"><button class="discover line" data-a="find" aria-label="Search the folio /">${I("search", 17)}<span>Search the folio</span><kbd>/</kbd></button><span class="divider"></span>
 <button class="line ${S.view === "saved" ? "pine strong" : ""}" data-a="go:saved" aria-labelledby="savedLabel savedNr">${I("book", 18)}<span id="savedLabel">Saved</span> <b class="count" id="savedNr">${saved.size}</b></button>
 <button class="line" data-a="sources" aria-label="Data sources">${I("source", 17)}<span>Sources</span></button></div></div>
 <nav class="siteNav" aria-label="Primary"><div class="sections">${Object.entries(nav)
   .map(([id, t]) => `<button data-a="go:${id}" ${S.view === id ? 'aria-current="page"' : ""}>${t}</button>`)
   .join(
     "",
   )}</div><a class="atlasEntry" href="${import.meta.env.BASE_URL}atlas/"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" width="16" height="16"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.7" ry="10"/><path d="M2 12h20"/></svg>Research Atlas</a><a class="screenEntry" href="${import.meta.env.BASE_URL}screening/">Screening</a><a class="integrityEntry" href="${import.meta.env.BASE_URL}integrity/">Integrity report</a><button data-a="sources" class="edition" aria-label="Edition of ${date}">${I("calendar", 15)} ${date}</button></nav>`;
    if (refresh) $("mast").prepend(refresh);
    $("foot").innerHTML =
      `<div class="line between wrap foot">${logo()}<span class="small mute">Medical image analysis · ${date} edition</span><div class="line">${workspace()}${btn("sources", "Data sources", "link")}${btn("rules", "Review criteria", "link")}</div></div>`;
  }

  const encodedFigure = new Map();
  function printPlate(k) {
    if (encodedFigure.has(k)) return encodedFigure.get(k);
    function rings(x, y, rx, ry, rotation, tone, phase, spin, w = 1, count = 55) {
      let lines = "";
      for (let j = 0; j < count; j++) {
        const r = 1 - (0.94 * j) / count;
        let path = "";
        for (let a = 0; a < 165; a++) {
          const q = (a * Math.PI * 2) / 165,
            t = q + spin * (1 - r),
            wave =
              1 +
              0.121 * Math.cos(3 * q + phase + r * 1.8) +
              0.069 * Math.sin(5 * q + phase * 0.5 - r * 1.42) +
              0.031 * Math.cos(7 * q + phase + r * 2) +
              0.073 * Math.sin(2 * q + phase * r);
          const X = Math.cos(t) * rx * r * wave + (1 - r) * 20 * Math.sin(phase),
            Y = Math.sin(t) * ry * r * wave + (1 - r) * 27 * Math.cos(phase);
          path += (a ? "L" : "M") + X.toFixed(1) + " " + Y.toFixed(1);
        }
        lines += `<path d="${path}Z" stroke-width="${(w * (j % 6 === 0 ? 1.55 : 1.04)).toFixed(2)}" opacity="${(0.56 + 0.42 * r).toFixed(2)}"/>`;
      }
      return `<g transform="translate(${x} ${y}) rotate(${rotation})" stroke="${tone}" fill="none">${lines}</g>`;
    }
    const cross = (x, y) =>
      `<path d="M${x - 6} ${y}h12m-6-6v12" stroke="#675f4f" opacity=".6" stroke-width=".95"/>`;
    const t =
      k === 0
        ? rings(294, 209, 203, 147, -24, "#165749", 0.91, 0.76, 1.08, 53) +
          rings(420, 229, 159, 125, 129, "#b44524", 2.55, -1.23, 1, 48)
        : k === 1
          ? rings(265, 198, 115, 156, 12, "#115849", 1.71, 1.3, 1, 42) +
            rings(430, 210, 125, 157, -15, "#2d5c54", 2.38, -1.26, 1, 44) +
            rings(352, 211, 62, 130, 7, "#b45a35", 0.05, 0.54, 0.96, 24)
          : rings(281, 189, 179, 104, -16, "#9b4027", 0.5, 0.6, 1.06, 36) +
            rings(352, 222, 175, 109, -16, "#3a7763", 0.5, 0.6, 1.02, 36) +
            rings(412, 255, 175, 108, -16, "#214f4a", 0.5, 0.6, 1, 36);
    let svg = `<svg viewBox="0 0 680 428" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Abstract illustration of overlapping contours, decorative only">
 <defs><pattern id="paperGrid" width="11.5" height="11.5" patternUnits="userSpaceOnUse"><circle cx="5.75" cy="5.75" r=".66" fill="#565b40" opacity=".28"/></pattern></defs>
 <rect width="680" height="428" fill="url(#paperGrid)"/>
 <g fill="none" stroke="#878d76" stroke-width=".85" opacity=".78"><path d="M37 214h606M340 20v388" stroke-dasharray="3 5"/><circle cx="340" cy="214" r="181" stroke-dasharray="2 5"/><circle cx="340" cy="214" r="141" stroke-dasharray="2 7"/></g>
 <g style="mix-blend-mode:multiply">${t}</g>
 ${[
   [27, 26],
   [653, 26],
   [27, 402],
   [653, 402],
 ]
   .map((x) => cross(...x))
   .join("")}
 <g font-size="12" font-family="Menlo, monospace" letter-spacing="1.2" fill="#4c6053"><text x="46" y="30">FIG. 0${k + 1}</text><text x="634" y="407" text-anchor="end">IF / 2026</text></g>
 <g stroke="#6e735f" opacity=".7">${Array.from({ length: 15 }, (_, i) => `<path d="M${46 + i * 5} 401v${i % 7 ? -4 : -9}"/>`).join("")}</g></svg>`;
    encodedFigure.set(k, svg);
    return svg;
  }
  const artTopics = [5, 4, 3];
  const features = [
    [
      "How robust is <em>abdominal segmentation</em> across scanners?",
      "Two TotalSegmentator studies connect CT and MRI datasets to a shared codebase. How far does the evidence for reliability extend?",
      "Abdominal segmentation",
      "CT and MRI",
    ],
    [
      "Can faster <em>brain segmentation</em> generalize?",
      "FastSurfer reports a one-minute GPU run for 95 brain structures. Its evaluation on 45 Human Connectome Project cases offers a way to examine generalization.",
      "Brain segmentation",
      "Structural MRI",
    ],
    [
      "What does higher <em>CT resolution</em> cost?",
      "A comparison of 1.5 mm and 3 mm CT scans traces how resolution affects runtime and memory use. The abdominal analysis is part of a whole-body study.",
      "Deployment efficiency",
      "Abdominal CT",
    ],
  ];
  function cover() {
    const k = S.slide,
      f = features[k],
      r = R[artTopics[k] - 1];
    return `<div class="covercopy"><div class="label">Research focus</div><h1>${f[0]}</h1><p class="lead">${f[1]}</p><div class="line coveractions">
 ${btn("topic:" + r.id, "Explore the evidence", "btn primary", "arrow")}${btn("timeline:" + r.id, "View timeline", "link", "arrow")}</div></div>
 <figure class="coverart"><div class="etch">${printPlate(k)}</div>
 <figcaption><span><i>Plate ${pad(k + 1)}</i> ${f[2]}<span class="figtype"> · ${f[3]}</span></span>
 <div class="line tight index">${ib("slide:-1", "left", "Previous feature")}<span style="margin:0 5px"><b>${k + 1}</b> / 3</span>${ib("slide:1", "arrow", "Next feature")}</div></figcaption></figure>`;
  }
  function spark(v, description = "", line = true) {
    const ymax = Math.max(1, ...v),
      pts = v.map((n, i) => [2 + (100 * i) / (v.length - 1), 26 - (22 * n) / ymax]);
    const poly = pts.map((t) => t.map((k) => k.toFixed(1)).join(",")).join(" ");
    return `<svg class="spark" role="img" aria-label="${E(description)}" viewBox="0 0 105 30"><title>${E(description)}</title>${line ? `<polygon fill="#e2eee3" points="2,29 ${poly} 102,29"/><polyline fill="none" stroke="#1c735a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${poly}"/><circle cx="102" cy="${pts.at(-1)[1]}" r="2.6" fill="#1c735a"/>` : pts.map(([x, y], i) => `<rect width="5.8" x="${x * 0.96}" y="${y}" height="${27 - y}" rx="1" fill="${v[i] ? "#297963" : "#bccbbe"}" opacity="${i >= 10 ? 1 : 0.65}"/>`).join("")}</svg>`;
  }
  function home() {
    return `<section class="cover" id="cover">${cover()}</section>
 <div class="grid homegrid"><section>${st("Research directions", "main:0", "Full analysis")}
 <div class="rank col"><span>Direction</span><span>Papers</span><span>Repos</span><span>News</span><span>${span}</span></div>
 ${mainstream.map((d, i) => `<button class="rank" data-a="main:${M.indexOf(d)}"><span class="rname">${shortM[M.indexOf(d)]}</span><span>${num(d.counts.paper)}</span><span>${num(d.counts.github)}</span><span>${d.counts.news}</span>${spark(d.months, d.name + " · Monthly papers · " + d.months.join(", "))}</button>`).join("")}
 <p class="fine">Counts cover ${startDate} to ${date}. Lines show monthly paper counts scaled by row. The last month may be partial.</p>
 </section>
 <section>${st("Latest news", "go:news", "All news")}${N.slice(0, 3)
   .map(
     (x, i) =>
       `<article class="bulletin"><div class="line between"><span class="caps rust">${E(x.source)}</span><time class="micro mute">${pretty(x.date)}</time></div><h4 class="headline">${btn("item:n:" + i, E(x.title), "")}</h4></article>`,
   )
   .join("")}</section></div>
 <section class="section">${st("Evidence review", "topic:5", "All 14 topics")}<div class="grid three">${[
   4, 11, 1,
 ]
   .map((id) => {
     let x = R[id - 1];
     return `<article class="panel"><div class="line between">${tag(x.passAll)}<span class="micro mono mute">${passing(x)} / 6</span></div><h3 class="mt">${btn("topic:" + id, x.n[2], "")}</h3><p class="small mute mt">${x.n[3]}</p><div class="mt">${btn("topic:" + id, "Read review", "link", "arrow")}</div></article>`;
   })
   .join("")}</div></section>
 <div class="grid homegrid section"><section>${st("Recent papers", "go:papers", "Paper library")}${P.slice(
   0,
   4,
 )
   .map((p) => paperCard(p, true))
   .join("")}</section>
 <section>${st("Open source", "go:open", "Browse projects")}${G.slice(0, 4)
   .map((g) => repoCard(g, true))
   .join("")}</section></div>`;
  }
  function saveCard(x) {
    return btn("item:" + x.kind + ":" + x.i, E(x.title || x.key), "");
  }
  function authorLine(p, lim = 3) {
    const authors = p.authors
      .slice(0, lim)
      .map((name, i) =>
        btn(
          "author:" + allAuthors.get(name)?.i,
          E(name) + (i < Math.min(p.authors.length, lim) - 1 ? "," : ""),
          "",
        ),
      );
    return authors.join(" ") + (p.authors.length > lim ? " et al." : "");
  }
  const screened = D.integrityVersion === 1;
  const noticeDate = D.publicationIndex?.checked;
  const audit = D.publicationIndex?.screening;
  const projectReviews = Object.entries(audit?.findings || {}).filter(
    ([k, rows]) => k.startsWith("github:") && rows.some((f) => f.review),
  );
  const statusOf = (p) => (screened ? (p.integrity?.state ?? "unflagged") : "unknown");
  const checks = {
    review: "Needs review",
    notice: "Notices & labels",
    context: "Split clarified in paper",
    retracted: "Retracted",
    unflagged: "No flags found",
    unknown: "Insufficient data",
  };
  function matchesCheck(p, filter) {
    const status = statusOf(p);
    if (!filter) return true;
    if (filter === "exclude-retracted") return status !== "retracted";
    if (filter === "hide") return status === "unknown" || status === "unflagged" || status === "context";
    if (filter === "image") return !!p.sample?.figures;
    if (filter === "reference") return !!p.sample?.sampled;
    if (filter === "repro") return p.integrity?.reasons?.some((f) => f.kind === "repro");
    if (filter === "split" || filter === "numbers")
      return p.integrity?.reasons?.some((r) =>
        filter === "split" ? r.kind === "split" : ["metric", "consistency"].includes(r.kind),
      );
    return status === filter;
  }
  function checkBar(rows, chosen) {
    if (!screened)
      return `<p class="fine">This edition has no integrity checks. ${workspace("papers/library", "Run a local comparison")}</p>`;
    const choices = [
      ["", "All records"],
      ...(noticeDate && !audit ? [["exclude-retracted", "Exclude retracted"]] : []),
      ["hide", "Hide flagged records"],
      ...Object.entries(checks).filter(([k]) => (noticeDate && !audit) || k !== "retracted"),
      ["split", "Patient splits"],
      ["numbers", "Numerical checks"],
      ...(audit
        ? [
            ["image", "Figures screened"],
            ["reference", "References checked"],
            ["repro", "Result checks"],
          ]
        : []),
    ].map(([key, name]) => [key, name + " (" + num(rows.filter((p) => matchesCheck(p, key)).length) + ")"]);
    return `<div class="integrity-bar small"><label for="integrity">Integrity checks</label>
      ${select("integrity", chosen, choices, "Integrity checks")}
      <span class="mute" role="status">${num(rows.filter((p) => p.integrity?.state === "review").length)} need review · ${num(rows.filter((p) => p.integrity?.state === "notice").length)} notices or labels${audit ? "" : noticeDate ? " · " + num(rows.filter((p) => p.integrity?.state === "retracted").length) + " retracted" : " · Publication index unavailable"}</span>
      ${btn("integrity-help", "How checks work", "link end", "info")}</div>`;
  }
  function auditSummary() {
    if (!audit) return "";
    return `<h3 class="space">Removed before indexing</h3>
    <p class="mt">${num(audit.retracted)} retracted papers · ${num(audit.withdrawn)} withdrawn as duplicates · ${num(audit.riskPapers)} high-risk papers · ${num(audit.riskProjects)} high-risk projects</p>
    <p class="mt">PubMed · ${E(audit.pubmed)}. High risk requires two strong evidence categories totaling at least ${num(audit.threshold)} points. Scores are uncalibrated.</p>
    <h3 class="space">Library-wide screening</h3>
    <p class="mt">${num(audit.figures)} figures across ${num(audit.imagePapers)} papers · ${num(audit.references)} citations across ${num(audit.referencePapers)} papers · ${num(audit.projectReferences)} project citations · ${num(audit.projects)} projects screened.</p>
    <p class="mt">${num(audit.metrics)} arithmetic checks · ${num(audit.artifacts)} artifact checks · ${num(audit.independent)} independent run comparisons. Deeper checks depend on available materials and queue progress. Missing material carries no penalty.</p>
    ${projectReviews.length ? '<h3 class="space">Project claims to review</h3>' : ""}
    ${projectReviews
      .slice(0, 20)
      .map(
        ([k, fs]) =>
          `<p class="mt hardwrap">${external("https://github.com/" + k.slice(7), k.slice(7))} · ${fs
            .filter((f) => f.review)
            .map((f) => E(f.detail))
            .join(" ")}</p>`,
      )
      .join("")}`;
  }
  function checkHelp() {
    show(
      "Integrity checks",
      `<h2>What to check before citing</h2>
      ${auditSummary()}
      <h3 class="space">Publication status</h3><p class="mt">${noticeDate ? external("https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/", "Crossref · Retraction Watch") + " · Index retrieved " + E(noticeDate) + ". Original DOI or PMID matches only. We check for reinstatements." : "This edition has no publication index."} A notice is separate from the original.</p>
      <h3 class="space">Manual review</h3><p class="mt">Verify metrics, intervals and patient separation. See ${external("https://github.com/RSNA/CLAIM/blob/main/claim_full.md", "CLAIM, item 20")}.</p>
      <p class="mt">Review shared controls, comparison figures and ambiguous citations in context.</p>`,
    );
  }
  function checkEvidence(p) {
    if (!screened) return "";
    const status = statusOf(p);
    const open = !!p.sample || !!p.integrity?.reasons || !["unflagged", "unknown"].includes(status);
    const coverage = !noticeDate
      ? "Publication index unavailable."
      : p.noPublicationId
        ? "No original DOI or PMID for the status check."
        : "Retraction Watch index · " +
          E(noticeDate) +
          (p.integrity?.reasons?.some((r) => r.kind === "publication") ? "" : " · No matching notice.");
    return `<details class="integrity-detail" ${open ? "open" : ""}><summary>Integrity checks · ${E(checks[status])}</summary>
      ${(p.integrity?.reasons || []).map((r) => `<p class="mt">${E(r.message)}</p>${r.excerpt ? `<blockquote>${E(r.excerpt)}</blockquote>` : ""}`).join("")}
      ${(p.integrity?.links || []).map((r) => `<p class="mt">${external(r.url, r.title)} · ${E(r.basis)}</p>`).join("")}
      ${audit ? `<p class="mt">${p.sample?.figures ? num(p.sample.figures) + " figures compared" : "Figures not checked"} · ${p.sample?.sampled ? num(p.sample.verified) + " of " + num(p.sample.sampled) + " checked references matched" : "References not checked"}</p>` : ""}
      <p class="fine">${coverage} ${status === "unknown" ? "No abstract for numerical or split checks." : ""} Evidence is limited to the material shown.</p></details>`;
  }
  function checkBadge(p) {
    const state = statusOf(p);
    if (!screened || state === "unflagged" || state === "unknown") return "";
    if (state === "context") return '<span class="tag outline">Split clarified in paper</span>';
    const label =
      state === "review"
        ? {
            image: "Compare figures",
            reference: "Check reference",
            repro: "Check results",
            split: "Check patient split",
            metric: "Check metric",
            consistency: "Check interval",
          }[p.integrity.reasons?.[0]?.kind]
        : null;
    return `<span class="tag wait">${E(label || (state === "notice" ? "Publication update" : checks[state]))}</span>`;
  }
  function paperCard(p, short = false) {
    return `<article class="feeditem ${short ? "compact" : ""}"><div class="flex"><div class="meta"><time>${pretty(p.date)}</time><span class="kind">${E(p.source)}</span>${!short && p.journal ? "<span>" + E(p.journal) + "</span>" : ""}${checkBadge(p)}</div><h3>${saveCard(p)}</h3><div class="summary">${authorLine(p, short ? 2 : 4)}</div>
 ${
   short
     ? ""
     : `<div class="tags">${p.directions.map((d) => btn("filter:dir:" + d, shortM[M.findIndex((v) => v.id === d)], "tag")).join("")}${p.scenarios
         .slice(0, 3)
         .map((d) => btn("filter:area:" + d, E(areas[d]), "tag outline"))
         .join("")}${external(p.url, "Source", "small end")}</div>`
 }</div>${mark(p)}</article>`;
  }
  function repoStats(x) {
    return `<div class="repoStats">${x.stars != null ? " <span>" + I("star", 15) + " " + num(x.stars) + " stars</span>" : ""}${x.forks != null ? " <span>" + I("fork", 15) + " " + num(x.forks) + " forks</span>" : ""}${x.language ? `<span><i class="signal pine"></i>${E(x.language)}</span>` : ""}</div>`;
  }
  function repoCard(x, short = false) {
    return `<article class="feeditem ${short ? "compact" : ""}"><div class="flex"><div class="meta"><span class="kind">${E(x.topics[0] || "GitHub")}</span><time>Updated ${pretty(x.date)}</time></div><h3>${saveCard(x)}</h3>
 ${short ? "" : '<p class="summary">' + E(x.description) + "</p>"}${repoStats(x)}</div>${mark(x)}</article>`;
  }
  function newsCard(x) {
    return `<article class="feeditem"><div class="flex"><div class="meta"><span class="kind">${E(x.source)}</span><time>${pretty(x.date)}</time></div><h3>${saveCard(x)}</h3>
 ${x.description ? '<p class="summary">' + E(x.description) + "</p>" : ""}<div class="tags">${x.topics
   .slice(0, 3)
   .map((s) => `<span class="tag">${E(s)}</span>`)
   .join("")}${external(x.url, "Full story", "small end")}</div></div>${mark(x)}</article>`;
  }
  function paginate(k, list, renderRow, size = 12) {
    const max = Math.max(1, Math.ceil(list.length / size));
    const page = (pages[k] = Math.max(1, Math.min(max, pages[k]))),
      from = (page - 1) * size;
    if (!list.length) return empty();
    return `<div class="pageinfo">${k === "news" && list.length === N.length - 3 ? "More news · " : ""}Showing ${num(from + 1)}–${num(Math.min(from + size, list.length))} of ${num(list.length)}</div>${list
      .slice(from, from + size)
      .map((x) => renderRow(x))
      .join(
        "",
      )}${max > 1 ? `<div class="line between pager"><button data-a="page:${k}:-1" class="btn" ${page === 1 ? "disabled" : ""}>${I("left")} Previous</button><span class="small mute">Page ${page} of ${max}</span><button class="btn" data-a="page:${k}:1" ${page === max ? "disabled" : ""}>Next ${I("arrow")}</button></div>` : ""}`;
  }
  function topCounts(list, keys, lim = 9) {
    const count = new Map();
    for (let v of list) for (let k of keys(v)) if (k) count.set(k, (count.get(k) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).slice(0, lim);
  }
  const directionsOpt = [["", "All directions"], ...M.map((d, i) => [d.id, shortM[i]])];
  const mapping = (a) => a.map((s) => [s, s]);
  const qmatch = (q, ...parts) => !q || lower(parts.join(" ")).includes(lower(q.trim()));
  function sideLinks(header, list, k, active) {
    return `<div class="sideList"><h3>${header}</h3>${list.map(([name, n, val]) => `<button class="listbtn ${active === (val || name) ? "on" : ""}" data-a="filter:${k}:${E(encodeURIComponent(val || name))}"><span class="flex hardwrap">${E(name)}</span><span class="mono">${num(n)}</span></button>`).join("")}</div>`;
  }
  const summaryLink = (id, t) => btn("go:" + id, t, "link", "arrow");
  function library(view) {
    const f = state[view],
      isPaper = view === "papers",
      isRepo = view === "open",
      isAuthors = view === "authors",
      src = isRepo ? G : N;
    const heading = isPaper
      ? title(
          "Paper library",
          "Browse the core collection by publication date, research direction or anatomy.",
          stats([
            [num(P.length), "Core papers"],
            [M.length, "Directions"],
          ]),
        )
      : isRepo
        ? title(
            "Open source",
            "A selection of imaging projects. Open a repository to check its research links and recorded releases.",
            stats([
              [num(G.length), "Projects"],
              [uList(G.map((x) => x.language)).length, "Languages"],
            ]),
          )
        : isAuthors
          ? title(
              "Researchers",
              "Explore publications by author name. Shared names may combine different researchers.",
              stats([
                [num(authors.length), "Author names"],
                [following.size, "Following"],
              ]),
            )
          : title(
              "Research news",
              "Published coverage of imaging studies, software and clinical research.",
              stats([
                [num(N.length), "Stories"],
                [uList(N.map((x) => x.source)).length, "Publishers"],
              ]),
            );
    const ask = isPaper
      ? "Search title, author, journal or DOI"
      : isRepo
        ? "Search projects, tools or topics"
        : isAuthors
          ? "Search author names"
          : "Search headlines or publishers";
    let fields = "";
    if (isPaper)
      fields =
        select("dir", f.dir, directionsOpt, "Research direction") +
        select("area", f.area, [["", "All anatomy"], ...Object.entries(areas)], "Anatomy") +
        select("source", f.source, [["", "All sources"], ...uList(P.map((p) => p.source))], "Data source") +
        select(
          "period",
          f.period,
          [
            ["", "All dates"],
            ...mapping(uList(P.map((p) => p.date.slice(0, 4))).reverse()),
            ...monthKeys.map((k) => [k, monthName(k) + " " + k.slice(0, 4)]),
          ],
          "Publication date",
        );
    else if (isAuthors)
      fields =
        select("dir", f.dir, directionsOpt, "Direction") +
        btn("only", f.only ? "Following only ✓" : "Following only", "btn " + (f.only ? "onmark" : ""));
    else
      fields =
        select("topic", f.topic, [["", "All topics"], ...uList(src.flatMap((x) => x.topics))], "Topic") +
        (isRepo
          ? select(
              "lang",
              f.lang,
              [["", "All languages"], ...uList(G.map((x) => x.language))],
              "Programming language",
            )
          : select(
              "source",
              f.source,
              [["", "All publishers"], ...uList(N.map((x) => x.source))],
              "Publisher",
            ));
    const sorts = isAuthors
      ? [
          ["count", "Most papers"],
          ["name", "Name A–Z"],
        ]
      : [
          ...(isRepo
            ? [
                ["stars", "Most stars"],
                ["forks", "Most forks"],
              ]
            : []),
          ["new", "Newest first"],
          ["old", "Oldest first"],
        ];
    const archiveLink = workspace(
      { papers: "papers/library", authors: "teams", open: "github", news: "news" }[view],
      isAuthors ? "Track research teams" : "Full archive and filters",
    );
    return (
      heading +
      archiveLink +
      (isRepo && audit
        ? `<div class="integrity-bar small"><b>Integrity checks</b><span class="mute">Full archive · ${num(projectReviews.length)} projects need review</span>${btn("integrity-help", "How checks work", "link end", "info")}</div>`
        : "") +
      `<div class="filters">${search("q", f.q, ask)}${fields}${select("sort", f.sort, sorts, "Sort order")}${btn("reset", "Reset", "link")}</div><div id="results">${results(view)}</div>`
    );
  }

  function results(view) {
    const f = state[view];
    let list = [],
      side = "",
      above = "",
      card;
    if (view === "papers") {
      let scope = P.filter(
        (p) =>
          (!f.dir || p.directions.includes(f.dir)) &&
          (!f.source || p.source === f.source) &&
          (!f.area || p.scenarios.includes(f.area)) &&
          qmatch(f.q, p.title, p.authors, p.doi, p.journal),
      );
      above = checkBar(
        scope.filter((x) => x.date.startsWith(f.period)),
        f.integrity,
      );
      scope = scope.filter((p) => matchesCheck(p, f.integrity));
      list = scope.filter((x) => x.date.startsWith(f.period));
      card = paperCard;
      let n = monthKeys.map((key) => scope.filter((p) => p.date.startsWith(key)).length);
      side =
        `<div class="summaryChart"><h3>Papers by month</h3><div class="pubchart">${n.map((v, i) => `<button class="${f.period === monthKeys[i] ? "on" : ""}" data-a="filter:period:${monthKeys[i]}" title="${monthName(monthKeys[i])} · ${num(v)} papers" aria-label="${monthName(monthKeys[i])} ${monthKeys[i].slice(0, 4)}, ${num(v)} papers"><i style="height:${Math.max(1, (72 * v) / Math.max(1, ...n))}px"></i><span>${monthName(monthKeys[i])[0]}</span></button>`).join("")}</div><p class="fine">Select a bar to filter. The last month may be partial.</p></div>` +
        sideLinks(
          "By direction",
          M.map((m, i) => [shortM[i], P.filter((p) => p.directions.includes(m.id)).length, m.id]),
          "dir",
          f.dir,
        );
    } else if (view === "authors") {
      list = ranked
        .filter((x) => (!f.only || following.has(x.name)) && qmatch(f.q, x.name))
        .map((x) => ({ x, docs: f.dir ? x.docs.filter((p) => p.directions.includes(f.dir)) : x.docs }))
        .filter((u) => u.docs.length);
      if (f.sort === "name") list.sort((a, b) => a.x.name.localeCompare(b.x.name, "en"));
      else if (f.dir) list.sort((a, b) => b.docs.length - a.docs.length);
      card = ({ x, docs }) =>
        `<article class="author line between"><div class="flex"><h3>${btn("author:" + x.i, E(x.name), "")}</h3><p class="small mute mt">${docs.length} paper${docs.length === 1 ? "" : "s"} · ${
          topCounts(docs, (p) => p.directions, 2)
            .map(([k]) => shortM[M.findIndex((m) => m.id === k)])
            .join(" / ") || "Other imaging research"
        }</p></div>${follow(x)}</article>`;
      side = `<div class="sideList"><h3>Following</h3>${
        [...following]
          .slice(0, 12)
          .map((n) => (allAuthors.has(n) ? btn("author:" + allAuthors.get(n).i, E(n), "listbtn") : ""))
          .join("") ||
        '<p class="small mute">Follow a name to keep its publications close at hand in this edition.</p>'
      }</div><p class="fine">Counts use exact author-name matches in the core collection. They do not establish identity, affiliation or seniority.</p>`;
    } else if (view === "news") {
      list = N.filter(
        (x) =>
          (!f.topic || x.topics.includes(f.topic)) &&
          (!f.source || f.source === x.source) &&
          qmatch(f.q, x.title, x.source, x.description, x.topics),
      );
      card = newsCard;
      side = sideLinks(
        "Publishers",
        topCounts(N, (x) => [x.source]),
        "source",
        f.source,
      );
      if (!f.q && !f.topic && !f.source && f.sort === "new") {
        const featured = list.splice(0, 3);
        if (pages.news === 1)
          above = `<div class="newscards">${featured.map((x) => `<article><div class="line between"><span class="caps">${E(x.topics[0] || "Research")}</span>${mark(x)}</div><h3>${saveCard(x)}</h3><div class="byline">${E(x.source)} · ${pretty(x.date)}</div></article>`).join("")}</div>`;
      }
    } else {
      list = G.filter(
        (x) =>
          (!f.topic || x.topics.includes(f.topic)) &&
          (!f.lang || x.language === f.lang) &&
          qmatch(f.q, x.key, x.description, x.topics, x.language),
      );
      card = repoCard;
      side = `<div class="sideList"><h3>Linked to reviews</h3>${G.filter((x) =>
        verifiedRepos.has(lower(x.key)),
      )
        .map((x) => btn("item:g:" + x.i, E(x.key.split("/").at(-1)) + " " + I("arrow", 14), "listbtn"))
        .join("")}</div><div class="space">${sideLinks(
        "Topics",
        topCounts(G, (x) => x.topics),
        "topic",
        f.topic,
      )}</div>`;
    }
    if (view !== "authors")
      list.sort((a, b) =>
        ["stars", "forks"].includes(f.sort)
          ? (b[f.sort] ?? -1) - (a[f.sort] ?? -1)
          : (f.sort === "old" ? 1 : -1) * a.date.localeCompare(b.date),
      );
    return (
      above +
      `<div class="browse"><section>${paginate(view, list, card)}</section><aside class="sticky">${side}</aside></div>`
    );
  }
  const verifiedRepos = new Set(R.flatMap((r) => r.code.filter(approved).map((c) => lower(c.name))));
  const follow = (x) =>
    btn(
      "follow:" + x.i,
      following.has(x.name) ? "Following " + I("check", 14) : "Follow " + I("plus", 14),
      "btn " + (following.has(x.name) ? "onmark" : ""),
    );
  function savedRecord(uid) {
    const item = entityMap.get(uid);
    if (item) return item;
    // Selections rotate independently of the archive. Show these keys in
    // Saved and its export even when the current edition has no display row.
    const kind = uid[0],
      title = uid.slice(2);
    const url = kind === "g" && /^[\w.-]+\/[\w.-]+$/.test(title) ? "https://github.com/" + title : "";
    return { uid, kind, title, url, unlisted: true };
  }
  function savedView() {
    const all = [...saved].reverse().map(savedRecord);
    const list = all.filter((v) => S.saved === "all" || v.kind === S.saved);
    let menuItems = [
      ["all", "All", all.length],
      ...[
        ["p", "Papers"],
        ["g", "Projects"],
        ["n", "News"],
        ["r", "Topics"],
      ].map(([id, t]) => [id, t, all.filter((x) => x.kind === id).length]),
    ];
    return (
      title(
        "Saved items",
        persistent
          ? "Your reading list is stored in this browser."
          : "Browser storage is unavailable. Your reading list lasts for this session.",
        all.length ? btn("export", "Export list", "btn", "down") : "",
      ) +
      workspace("saved", "All saved papers and notes") +
      menu("saved", S.saved, menuItems, "tabs") +
      (list.length
        ? paginate("saved", list, (x) => {
            if (x.unlisted) {
              const archive = workspace({ p: "saved", g: "github", n: "news" }[x.kind], "Open archive");
              const remove =
                x.kind === "p"
                  ? ""
                  : ib("forget:" + encodeURIComponent(x.uid), "book", "Remove from saved", "marked", true);
              return `<article class="feeditem"><div class="flex"><span class="meta">Outside this edition</span><h3 class="hardwrap">${external(x.url, x.title)}</h3>${archive}</div>${remove}</article>`;
            }
            if (x.kind === "r")
              return `<article class="feeditem"><div class="flex">${tag(x.passAll)}<h3>${btn("topic:" + x.id, E(topic(x)), "")}</h3><p class="summary">${x.n[2]}</p></div>${mark(x)}</article>`;
            return x.kind === "p" ? paperCard(x, true) : x.kind === "n" ? newsCard(x) : repoCard(x);
          })
        : empty(
            "Nothing saved here yet",
            `Use the bookmark beside a paper, project, story or review.<br><br>${summaryLink("papers", "Browse papers")}`,
          ))
    );
  }
  function evidenceLinks(r) {
    if (r.pairs.length)
      return r.pairs
        .map(({ p, d, c }) => {
          const paper = keypaper(r, p),
            v = r.data.find((x) => d === x.key),
            g = r.code.find((x) => c === x.key);
          return `<div class="bridge"><strong>${external(paper.url, (d === "hcp" ? "FastSurfer" : v.name) + " · " + paper.date.slice(0, 4))}</strong><div class="line wrap">${external(v.events.find((e) => e.date === v.pair[1]).url, d === "hcp" ? "HCP" : "Dataset")} ${v.pair[0].slice(0, 4)}–${v.pair[1].slice(0, 4)} ${external(g.url, "Code")} ${g.years[0]}–${g.years.at(-1)}</div></div>`;
        })
        .join("");
    return [r.data[0], r.code[0]]
      .map((v, i) => {
        if (!v) return "";
        const q = keypaper(r, v.linked[0]);
        return `<div class="bridge"><small>${i ? "Code" : "Dataset"} · ${approved(v) ? "Qualifies" : "Candidate"}</small><div>${external(v.url || v.events.at(-1).url, v.name)}</div>${q ? `<div class="small">${external(q.url, "Related paper · " + q.date.slice(0, 4))}</div>` : ""}</div>`;
      })
      .join("");
  }
  function evidenceSide(r) {
    if (!r) return empty("Select a topic", "");
    return `<div class="line between">${tag(r.passAll)}<div class="line tight"><span class="mono micro">${passing(r)}/6</span>${mark(r)}</div></div><h2>${r.n[0]}</h2><div class="pine mt">${r.n[1]}</div><p class="lead">${r.n[3]}</p>
 ${stats([
   [r.papers.length, "Papers"],
   [Object.keys(r.years).length, "Years"],
   [r.logic, "Four cues*"],
 ])}
 <h3>${r.passAll ? "Linked evidence" : "Evidence to check"}</h3>${evidenceLinks(r)}
 <div class="hint ${r.passAll ? "" : "wait"}">${r.n[4]}</div><div class="line wrap">${btn("review:" + r.id, "Open review", "btn primary", "arrow") + btn("timeline:" + r.id, "Timeline", "link", "arrow")}</div>
 <div class="fine">* Abstracts with a problem, method, evaluation and numerical result.</div>`;
  }
  function candidates() {
    const list = order.filter(
      (r) =>
        (S.status === "all" || r.passAll === (S.status === "pass")) &&
        qmatch(
          S.needle,
          topic(r),
          r.title,
          pad(r.id),
          ...r.code.map((x) => x.name),
          ...r.data.map((x) => x.name),
        ),
    );
    return list.sort((a, b) =>
      S.sort === "papers"
        ? b.papers.length - a.papers.length
        : S.sort === "name"
          ? topic(a).localeCompare(topic(b))
          : S.sort === "least"
            ? passing(a) - passing(b)
            : passing(b) - passing(a),
    );
  }
  function rowsHtml(list) {
    return `<div class="tr col"><span>${btn("sort:name", "Topic ↕", "")}</span>${btn("sort:papers", "Papers", "")}<span class="sparkcol">By year</span>${["Share", "Years", "Logic", "Data", "Code", "Link"].map((n, i) => `<span title="${flags[i]}">${n}</span>`).join("")}${btn("sort:rank", "Pass" + (S.sort === "least" ? "↑" : "↓"), "")}</div>
 ${
   list
     .map(
       (
         r,
       ) => `<button class="tr ${r.id === S.topic ? "chosen" : ""}" data-a="pick:${r.id}" aria-pressed="${r.id === S.topic}"><span class="line"><span class="idx mono">${pad(r.id)}</span><span class="dname"><b>${r.n[0]}</b><small>${r.n[1]}</small></span></span><span>${r.papers.length}</span>${spark(
         calYears.map((y) => r.years[y] || 0),
         "Papers per year, 2015–26: " + calYears.map((y) => r.years[y] || 0).join(", "),
         false,
       )}
 ${r.flags.map((ok, i) => `<span title="${flags[i]} · ${ok ? "Pass" : "Pending"}" aria-label="${flags[i]} ${ok ? "Pass" : "Pending"}" class="flag ${ok ? "hit" : "fail"}">${ok ? I("check", 15) : "–"}</span>`).join("")}<span class="mono ${r.passAll ? "pine" : "amber"}">${passing(r)}/6</span></button>`,
     )
     .join("") || empty()
 }
 <p class="legend">✓ Passed – Evidence needed. Bars show matches by year from 2015 to 2026, scaled per row. Topics 03 and 05 share the CT study.</p>`;
  }
  function reviewPage() {
    const list = candidates();
    if (list.length && !list.includes(section())) S.topic = list[0].id;
    return `<div class="grid splitView"><section class="matrix"><div class="controls">${menu(
      "status",
      S.status,
      [
        ["all", "All", 14],
        ["pass", "Sufficient", 3],
        ["wait", "Needs evidence", 11],
      ],
    )}${search("needle", S.needle, "Topic, dataset or code")}</div><div id="trRows">${rowsHtml(list)}</div></section><aside id="side" class="panel side sticky">${evidenceSide(list.length ? section() : null)}</aside></div>`;
  }
  function majorDetail(d) {
    return `<span class="label">Research profile</span><h2>${E(d.name)}</h2>${Object.entries(d.facets)
      .map(
        ([k, l], i) =>
          `<div class="facets"><small class="caps">${["Challenges", "Methods", "Applications"][i]}</small><p>${l
            .slice(0, 2)
            .map((x) => E(x.name))
            .join(" · ")}</p></div>`,
      )
      .join("")}
 <div class="line wrap">${btn("profile:" + d.id, "View evidence", "btn primary", "arrow") + btn("browse:" + d.id, "Browse papers", "link", "arrow")}</div>`;
  }
  function comparison(d) {
    let c = D.compare;
    return `<h3>Two 90-day periods</h3><p class="fine">Share of eligible records matching ${E(d.name.toLowerCase())}, by source. Changes are in percentage points.</p>
 <div class="tablecell col mt"><span>Source</span><span>Earlier</span><span>Recent</span><span>Change</span></div>${Object.entries(
   kinds,
 )
   .map(([k, t]) => {
     let v = compareSource(d.comparison, c, k);
     return `<div class="tablecell"><span>${t}</span><span>${v.previous.split(" ")[0]}</span><span>${v.recent.split(" ")[0]}</span><b class="${v.change.startsWith("-") ? "rust" : "pine"}">${v.change === "—" ? "—" : v.change + " pp"}</b></div>`;
   })
   .join("")}
 <p class="fine">${shortDate(bounds.previousStart)} – ${shortDate(bounds.previousEnd)} and ${shortDate(bounds.recentStart)} – ${shortDate(bounds.recentEnd)}. Changes are shown when both periods contain at least 30 records for a source.</p>`;
  }
  function mainstreamPage() {
    if (!mainstream.length)
      return empty("No mainstream directions yet", "No direction currently passes the ranking thresholds.");
    let d = mainstream.includes(M[S.main]) ? M[S.main] : mainstream[0];
    return `<div class="grid splitView"><div><div class="sectiontitle wrap"><h2>${mainstream.length === 5 ? "Five" : mainstream.length} mainstream directions</h2>${btn("mainrules", "How ranking works", "link", "info")}</div>
 <div class="matrix"><div class="mrank col"><span>Direction</span><span>Papers</span><span>Repos</span><span>News</span><span>Index</span></div>${mainstream
   .map(
     (m, i) =>
       `<button class="mrank ${m === d ? "chosen" : ""}" data-a="major:${M.indexOf(m)}"><span class="title">${E(m.name)}</span>${Object.keys(
         kinds,
       )
         .map(
           (k) =>
             `<span>${num(m.counts[k])}<span class="strip"><b style="width:${100 * m.shares[k]}%"></b></span></span>`,
         )
         .join("")}<b class="pine">${pct(m.score)}</b></button>`,
   )
   .join(
     "",
   )}</div><p class="fine">365 days ending ${date}. A record may match multiple directions. The index averages each direction’s share across the three sources.</p>
 <div class="panel space" id="periods">${comparison(d)}</div></div>
 <aside class="panel side sticky" id="profile">${majorDetail(d)}</aside></div>`;
  }

  function coverage(r, k) {
    const pool = r[k].filter(approved),
      items = pool.length ? pool : r[k].slice(0, 1);
    return calYears.map((y) =>
      items.some((x) => x.events.some((e) => e.date.startsWith(y))) ? (pool.length ? 2 : 1) : 0,
    );
  }
  function heatmap() {
    return `<div class="heat panel"><div class="sectiontitle wrap"><h3>Compare topics</h3>${menu(
      "metric",
      S.metric,
      [
        [0, "Papers"],
        [1, "Data"],
        [2, "Code"],
      ],
    )}</div><div class="heatrow col"><span>Topic</span>${calYears.map((y) => `<span>${y.slice(2)}</span>`).join("")}<span>${S.metric ? "Yrs" : "Total"}</span></div>${order
      .map((r) => {
        const vs = S.metric
          ? coverage(r, ["", "data", "code"][S.metric])
          : calYears.map((y) => r.years[y] || 0);
        return `<button data-a="timepick:${r.id}" class="heatrow ${r === section() ? "chosen" : ""}"><span>${r.n[0]} <span class="mute">· ${r.n[1]}</span></span>${vs.map((v, i) => `<i title="${calYears[i]} · ${S.metric ? ["No record", "Candidate", "Verified"][v] : v + " papers"}" style="background:${v ? (S.metric === 1 ? "#446783" : S.metric === 2 ? "#b05a36" : "#16604d") + ";opacity:" + (S.metric ? v / 2 : 0.17 + 0.83 * Math.sqrt(v / 60)) : "#edeee7"}"></i>`).join("")}<span>${S.metric ? vs.filter(Boolean).length : r.papers.length}</span></button>`;
      })
      .join(
        "",
      )}<p class="fine">${S.metric ? "Full color indicates a qualifying resource. Light color shows events from the first candidate when none qualified. Gray marks years without a recorded event." : "Darker cells indicate more matched papers. Each row uses the same scale. Early years were sampled together, then by year from 2023."}</p></div>`;
  }
  function timelinePage() {
    const r = section(),
      peak = Math.max(...Object.values(r.years));
    const track = (key, label) =>
      `<span class="axis">${label}</span>` +
      coverage(r, key)
        .map(
          (v, i) =>
            `<button class="yrdot ${v === 2 ? "y" + key : ""}" data-a="review:${r.id}:${key}" title="${calYears[i]} · ${["No event", "Candidate only", "Qualifying resource"][v]}" aria-label="Open ${label} history">${["·", "○", "●"][v]}</button>`,
        )
        .join("");
    return `<div class="timeplate"><div class="line between wrap"><div><div class="caps">Research timeline / ${pad(r.id)}</div><h2 class="mt">${topic(r)}</h2></div>${select(
      "timerow",
      r.id,
      order.map((x) => [x.id, pad(x.id) + " " + topic(x)]),
      "Review topic",
    )}</div>
 <div class="chart"><span class="axis">Papers</span>${calYears.map((y) => `<button class="yrbar" data-a="paperyear:${y}" aria-label="View ${r.years[y] || 0} papers in ${y}" ${r.years[y] ? "" : "disabled"}><div style="height:${r.years[y] ? Math.max(2, (115 * r.years[y]) / peak) : 0}px;${r.years[y] ? "" : "border:0"}"><span>${r.years[y] || ""}</span></div></button>`).join("")}
 <span></span>${calYears.map((y) => `<span><span class="phonehide">20</span>${y.slice(-2)}</span>`).join("")}${track("data", "Data")}${track("code", "Code")}</div>
 <div class="line between wrap mt"><div class="micro mute">● Qualifying resource ○ Candidate only · No event recorded<br>Click a bar for papers. Sampling varies by year.</div>${btn("review:" + r.id, "Open review", "btn", "arrow")}</div></div>
 <div class="grid splitView space"><div id="heatview">${heatmap()}</div><aside class="panel side sticky">${evidenceSide(r)}</aside></div>`;
  }
  function archivePage() {
    return `<h2>Earlier case studies</h2><p class="mute mt">17 November 2026 · A separate review of three topics using 5,330 core papers. These results are excluded from the 14-topic comparison.</p>
 <section class="grid three space">${D.prior.map((v, i) => `<article class="panel">${tag(v.ok)}<h3 class="mt">${v.title}</h3><p class="mute small mt">${v.count} original matches · ${v.flags.filter(Boolean).length}/6 checks</p><p class="space">${btn("prior:" + i, "View case study", "link", "arrow")}</p></article>`).join("")}</section>`;
  }
  function analysis() {
    const names = {
      review: "Compare the six evidence checks across 14 niche topics reviewed on 16 December 2026.",
      main: "Research problems, methods and applications across three sources.",
      time: "Trace papers, dataset releases and code maintenance by year.",
      prior: "Revisit the first three topic reviews.",
    };
    return (
      title(
        "Research analysis",
        names[S.analysis],
        S.analysis === "main"
          ? stats([
              [num(D.totals.paper), "Papers"],
              [num(D.totals.github), "Repositories"],
              [num(D.totals.news), "News items"],
            ])
          : S.analysis === "prior"
            ? ""
            : stats([
                ["14", "Topics"],
                ["3", "Sufficient"],
                ["11", "Need evidence"],
              ]),
      ) +
      `${$("researchTools").innerHTML}<div class="analysisbar line between">${menu(
        "analysis",
        S.analysis,
        [
          ["main", "Mainstream", mainstream.length],
          ["review", "Niche review", 14],
          ["time", "Timeline"],
          ["prior", "Archive", 3],
        ],
        "tabs",
      )}<div class="line">${S.analysis === "review" ? btn("csv", "Export", "link", "down") : ""}${btn(S.analysis === "main" ? "mainrules" : "rules", "Method", "link", "info")}</div></div>` +
      { main: mainstreamPage, review: reviewPage, time: timelinePage, prior: archivePage }[S.analysis]()
    );
  }
  function show(title, body) {
    $("modalbar").innerHTML = `<h2 id="mt">${E(title)}</h2>${ib("close", "close", "Close dialog")}`;
    $("inside").innerHTML = body;
    if (!$("modal").open) $("modal").showModal();
    $("modal").scrollTop = 0;
  }
  function reviewedPapers(r) {
    let f = state.evidence,
      linked = new Set([...r.data, ...r.code.filter(approved)].flatMap((x) => x.linked)),
      same = new Set(r.pairs.map((t) => t.p)),
      rank = (p) => (same.has(p.key) ? 2 : linked.has(p.key) ? 1 : 0);
    const list = r.papers
      .filter(
        (p) =>
          (!f.year || p.date.startsWith(f.year)) &&
          (!f.logic || p.logic) &&
          qmatch(f.q, p.title, p.doi, p.index),
      )
      .sort((a, b) => rank(b) - rank(a) || b.date.localeCompare(a.date));
    return paginate(
      "evidence",
      list,
      (
        p,
      ) => `<article class="record"><div class="line small wrap mute"><time>${E(p.date)}</time> ${rank(p) ? '<span class="tag">' + (rank(p) === 2 ? "Same-paper link" : "Resource link") + "</span>" : ""} ${E(p.index)}</div>
 <h4 class="mt">${external(p.url, p.title)}</h4><p class="small"><b class="${p.logic ? "pine" : "amber"}">${p.logic ? "Four cues" : "Partial cues"}</b> ${[p.problem, p.method, p.test, p.value].filter(Boolean).map(E).join(" · ")}</p>
 ${p.why ? `<p class="small mute mt">${E(p.why)}</p>` : ""}</article>`,
      10,
    );
  }
  function eventLine(e) {
    return `<div class="evline">${external(e.url, e.date || "Undated")}<span>${E(e.version ?? (e.kind === "release" ? "Release" : "Commit"))}</span><span class="mute">${E(e.note || e.label)}</span></div>`;
  }
  function reviewBody(r, key) {
    if (key === "study")
      return `<h2>${r.n[2]}</h2><p class="mt mute">${r.n[3]}</p><div class="checks">${[r.share + "% of original papers", r.papers.length + " papers · " + Object.keys(r.years).length + " years", r.logic + " abstracts with four cues", r.data.filter(approved).length + " qualifying sets", r.code.filter(approved).length + " qualifying projects", r.pairs.length + " verified links"].map((t, i) => `<div class="check ${r.flags[i] ? "" : "negative"}"><strong>${r.flags[i] ? "✓" : "–"} ${flags[i]}</strong>${t}</div>`).join("")}</div>
 <p class="small mute">${r.orig} original matches · ${r.reused} retained · ${r.papers.length - r.reused} added from supplementary searches · ${num(r.span)} days between dated papers</p>
 <hr><h3>${r.passAll ? "Linked evidence" : "Resource leads"}</h3>${evidenceLinks(r)}<div class="hint ${r.passAll ? "" : "wait"}">${r.n[4]}</div><div class="line between wrap">${btn("timeline:" + r.id, "View timeline", "link", "arrow") + btn("rules", "Read all criteria", "link", "info")}</div>`;
    if (key === "papers")
      return `<p class="small mute">Linked papers appear first. The four abstract cues are a problem, method, validation and numerical result. A value may describe a baseline or a change.</p><div class="filters mt">${search("paperq", state.evidence.q, "Title, journal or DOI")}${select("paperYear", state.evidence.year, [["", "All years"], ...Object.keys(r.years).reverse()], "Publication year") + btn("logic", "All four cues", "btn " + (state.evidence.logic ? "onmark" : ""))}</div><section id="rvpapers">${reviewedPapers(r)}</section>`;
    return `<p class="small mute">Includes candidates for verification. Only explicitly linked resources that meet the growth or maintenance requirements count.</p>
 ${r[key]
   .map(
     (
       v,
     ) => `<div class="record"><div class="line between wrap"><h4>${v.url ? external(v.url, v.name) : E(v.name)}</h4><span class="tag ${approved(v) ? "" : "wait"}">${approved(v) ? "Qualifies" : v.history ? "Paper link needed" : "Candidate"}</span></div>
 <p class="small mute">${v.note ? E(v.note) : v.years.length ? E(v.years.join(", ")) + " · " + num(v.days) + " days between sampled events" : v.status === 404 ? "Public URL unavailable at review." : "No qualifying events in the sample."}</p>
 ${v.linked.map((k) => `<p class="small mt">${external(keypaper(r, k).url, keypaper(r, k).title)}</p>`).join("")}
 ${key === "data" ? v.events.map(eventLine).join("") : v.events.length ? `<details ${approved(v) ? "open" : ""}><summary>${v.events.length} sampled events</summary>${[...v.events].reverse().map(eventLine).join("")}</details>` : ""}</div>`,
   )
   .join("")}`;
  }
  function openReview(r, key = "study", year = "") {
    S.inReview = r.id;
    S.dialogTab = key;
    if (key === "papers") {
      state.evidence = { q: "", year, logic: false };
      pages.evidence = 1;
    }
    show(
      "Topic " + pad(r.id) + " · " + topic(r),
      `<div class="line between">${tag(r.passAll)}${mark(r)}</div>${menu(
        "rtab",
        key,
        [
          ["study", "Review"],
          ["papers", "Papers", r.papers.length],
          ["data", "Datasets", r.data.length],
          ["code", "Code", r.code.length],
        ],
        "tabs",
      )}<div id="rvbody">${reviewBody(r, key)}</div>`,
    );
  }
  function mainProfile(d) {
    show(
      d.name,
      `<p class="mute small">Topic matches are grouped by recurring problems, methods and settings. Expand a row to inspect example sources.</p>${Object.values(
        d.facets,
      )
        .map(
          (items, i) =>
            `<h3 class="space">${["Research problems", "Technical methods", "Applications"][i]}</h3>${items.map((f) => `<details><summary>${E(f.name)} <span class="micro mute"> · ${num(f.counts.paper)} papers · ${num(f.counts.github)} repos · ${num(f.counts.news)} news</span></summary>${f.evidence.map((v) => `<p class="small mt">${kinds[v.kind]} ${external(v.url, v.title)}</p>`).join("")}</details>`).join("")}`,
        )
        .join(
          "",
        )}<h3 class="space">Example records</h3>${d.evidence.map((v) => `<p class="small mt">${kinds[v.kind]} ${external(v.url, v.title)}</p>`).join("")}<div class="space">${btn("browse:" + d.id, "Browse related papers", "btn primary", "arrow")}</div>`,
    );
  }
  function sources() {
    show(
      "Sources and coverage",
      `<div class="label">${date}</div><h2 class="mt">About this edition</h2>
 <p class="mt">${client.fallback ? "Showing the verified web edition while the data service catches up." : "The catalog updates with each published research archive."} Matching and ranking use explicit rules. No language model scores the evidence.</p>
 <div class="space"><h3>Paper library</h3><p class="mt small">${num(D.counts.papers)} distinct core papers from ${num(D.archive.papers)} collected records. Preprints may be present. The niche review uses a stricter published-work filter.</p></div>
 <div class="space"><h3>Projects and news</h3><p class="mt small">${num(D.counts.repos)} active imaging projects and ${num(D.counts.news)} news items have direct relevance to medical imaging. Browse all ${num(D.archive.signals)} signals in the full archive. Dates refer to code pushes or article publication.</p></div>
 <div class="space"><h3>Research analysis</h3><p class="mt small">The annual analysis covers ${num(D.totals.paper)} papers, ${num(D.totals.github)} repositories and ${num(D.totals.news)} news items. The 14 niche topics were reviewed on 16 December 2026 using supplementary searches. The earlier review is preserved in Archive.</p></div>
 <div class="actionbar">${btn("rules", "Niche review criteria", "btn") + btn("mainrules", "Mainstream method", "btn")}</div>
 <p class="small mute">The cover illustrations are abstract. Bookmarks and followed names stay in this browser. Use the advanced workspace to manage notes, backups, team tracking and source details.</p>
 <div class="actionbar">${workspace("sources", "Source details")}${workspace()}</div>`,
    );
  }

  function rules() {
    show(
      "Six evidence checks",
      `<h2>What qualifies a research topic?</h2><p class="mt">All six checks must pass. A missing link means it was not verified in this review. The checks do not establish scientific or clinical validity.</p>
 <ol class="olrules">${["The topic made up less than 10% of the original 8,260 core papers, before supplementary searches.", "At least three distinct papers, three publication years and 730 days between the first and last fully dated works.", "At least two abstracts each state the problem, method, evaluation and a numerical result near a metric.", "An explicitly linked dataset has two dated releases at least 365 days apart with confirmed image or annotation growth. Metadata changes alone do not qualify.", "A linked, unarchived repository has releases or source commits in three or more years spanning at least 730 days, with activity in the last 365 days. Activity need not be continuous.", "At least one paper links both a qualifying dataset and a qualifying repository. Two different papers cannot satisfy this check together."].map((t, i) => `<li><b>${flags[i]}.</b> ${t}</li>`).join("")}</ol>
 <p class="small mute">The review started with 419 original works. PubMed and Europe PMC each supplied 83 bounded searches with up to 18 records per query. Supplementary searches yielded 1,817 distinct records after retraction screening. Title and identifier matching reduced duplication across collections. English keywords and sampling limits can miss relevant studies.</p>
 <p class="small mute mt">2015–2022 was searched as a single period. Later years were sampled separately to 16 December 2026. Annual matches are not a growth estimate.</p>`,
    );
  }
  function mainRules() {
    show(
      "Mainstream ranking",
      `<h2>Three sources, equal weight</h2><p class="mt">Each topic receives the mean of its shares of papers, repositories and news. A direction needs three papers, at least two records in each of two sources, and a mean share of 5% or greater.</p><p class="mt">The annual window runs from ${startDate} to ${date}. Counts can overlap. The two 90-day periods omit the calculation day and compare shares within each source.</p><div class="space">${M.map((d) => `<div class="line between record"><span>${E(d.name)}</span><span class="mono ${d.mainstream ? "pine" : "mute"}">${pct(d.score)}</span></div>`).join("")}</div>`,
    );
  }

  function previous(v) {
    show(
      "17 November 2026 · Earlier review",
      `<h2>${E(v.title)}</h2><div class="mt">${tag(v.ok)}</div><div class="checks">${v.flags.map((ok, i) => `<div class="check ${ok ? "" : "negative"}">${ok ? "✓" : "–"} ${flags[i]}</div>`).join("")}</div><h3>Publications</h3>
 ${v.papers.map((x) => `<p class="mt small">${x.date.slice(0, 4)} ${external(x.url, x.title)}</p>`).join("")}
 ${[v.datasets, v.repos].map((items, i) => `<h3 class="space">${i ? "Repositories" : "Datasets"}</h3>${items.map((x) => `<div class="record"><p class="mt">${external(x.url, x.title)}</p>${x.events.map(eventLine).join("")}</div>`).join("") || '<p class="mute mt">None verified.</p>'}`).join("")}`,
    );
  }
  function item(k, i) {
    const x = entity[k][i];
    if (!x) return;
    if (k === "r") return openReview(x);
    if (k === "p") {
      show(
        "Paper details",
        `<div class="line between"><span class="caps rust">${E(x.source)} · ${pretty(x.date)}</span>${mark(x)}</div>
 <h2 class="mt">${E(x.title)}</h2><div class="by">${authorLine(x, 18)}</div><div class="small mute mt">${E(x.journal)}</div>
 <div class="actionbar">${external(x.url, "Open paper", "btn primary")}${x.doi ? external("https://doi.org/" + x.doi, "DOI", "btn") : ""}${btn("cite:" + i, "Copy citation", "btn")}</div>
 ${checkEvidence(x)}
 <h3>Abstract</h3><p class="abstract" id="abstractText">Opening the archived abstract…</p><div class="line wrap">${x.directions.map((d) => btn("browse:" + d, shortM[M.findIndex((m) => m.id === d)], "tag")).join("")}</div>`,
      );
      const dest = $("abstractText");
      client
        .abstract(x)
        .then((text) => (dest.textContent = text || "No abstract was included in the source record."))
        .catch(async () => {
          dest.textContent = "Unable to load the abstract. Open the paper to read it online.";
          if (await checkEdition()) {
            announceUpdate();
            dest.innerHTML = btn("reload", "Load the new edition", "link");
          }
        });
    } else if (k === "g") {
      const linked = R.filter((r) => r.code.some((c) => lower(c.name) === lower(x.key)));
      const history = linked[0]?.code.find((c) => lower(c.name) === lower(x.key));
      show(
        "Repository",
        `<div class="line between"><time class="micro">Last push · ${pretty(x.date)}</time>${mark(x)}</div><h2 class="mt">${E(x.key)}</h2>${repoStats(x)}<p class="mt">${E(x.description)}</p>
 <div class="actionbar">${external(x.url, "Open on GitHub", "btn primary")}</div><div class="line wrap">${x.topics.map((t) => `<span class="tag">${E(t)}</span>`).join("")}</div>
 ${linked.length ? `<h3 class="space">Appears in these reviews</h3>${linked.map((r) => btn("review:" + r.id + ":code", E(topic(r)) + " " + I("arrow"), "listbtn")).join("")}<p class="fine">A candidate link does not automatically qualify. See each review for the specific checks.</p>` : ""}
 ${history?.events.length ? `<h3 class="space">Sampled maintenance</h3>${[...history.events].reverse().map(eventLine).join("")}` : ""}`,
      );
    } else {
      show(
        "News item",
        `<div class="line between"><span class="caps rust">${E(x.source)}</span>${mark(x)}</div><h2 class="mt">${E(x.title)}</h2><p class="small mute mt">${pretty(x.date)}</p><div class="line wrap mt">${x.topics.map((t) => `<span class="tag">${E(t)}</span>`).join("")}</div><p class="mt">${E(x.description)}</p><div class="actionbar">${external(x.url, "Read the story", "btn primary")}</div><p class="fine">The headline comes from the publisher. This edition does not independently evaluate claims in news coverage.</p>`,
      );
    }
  }
  async function showAuthor(entry) {
    if (!entry) return;
    if (!loaded.has("papers")) {
      show("Author record", '<p role="status" id="authorLoading">Loading publications…</p>');
      const marker = $("authorLoading");
      try {
        await ensure(["papers"]);
      } catch {
        marker.textContent = "Could not load publications.";
        return;
      }
      if (!$("modal").open || marker !== $("authorLoading")) return;
    }
    const x = allAuthors.get(entry.name);
    if (!x) return;
    show(
      "Author record",
      `<div class="line between"><h2>${E(x.name)}</h2>${follow(x)}</div><p class="small mute mt">${x.docs.length} publications with this name. Shared names can refer to different people.</p><div class="space">${x.docs.map((p) => paperCard(p, true)).join("")}</div>`,
    );
  }
  function findResults(q) {
    if (!q.trim())
      return `<div class="space"><span class="caps mute">Jump to</span>${[...Object.entries(nav).slice(1), ["saved", "Saved items"]].map(([id, t]) => btn("go:" + id, t + " " + I("arrow", 14), "searchResult")).join("")}</div>`;
    const groups = [
      ["Topics", order.filter((r) => qmatch(q, topic(r), r.title))],
      ["Papers", P.filter((p) => qmatch(q, p.title, p.doi, p.authors))],
      ["Repositories", G.filter((x) => qmatch(q, x.key, x.description))],
      ["News", N.filter((x) => qmatch(q, x.title, x.source))],
      ["Researchers", ranked.filter((x) => qmatch(q, x.name))],
    ];
    return (
      groups
        .filter(([, list]) => list.length)
        .map(
          ([t, list]) =>
            `<div class="space"><span class="caps mute">${t} · ${num(list.length)}</span>${list
              .slice(0, 5)
              .map((x) =>
                btn(
                  x.kind ? "item:" + x.kind + ":" + x.i : "author:" + x.i,
                  E(x.kind === "r" ? topic(x) : x.title || x.key || x.name),
                  "searchResult",
                ),
              )
              .join("")}</div>`,
        )
        .join("") || empty("No results", "Try a term like “retina” or “FastSurfer”.")
    );
  }
  function find() {
    show(
      "Search the folio",
      search("global", "", "Find a topic, title, author or repository") +
        '<div id="matches">' +
        findResults("") +
        "</div>",
    );
    $("global").focus();
  }
  async function searchAll() {
    const field = $("global"),
      matches = $("matches");
    if (!field.value.trim() || loaded.size === 3) {
      matches.innerHTML = findResults(field.value);
      return;
    }
    matches.innerHTML = '<p class="space mute" role="status">Loading the full index…</p>';
    try {
      await ensure(["papers", "repos", "news"]);
      matches.innerHTML = findResults(field.value);
    } catch {
      if (await checkEdition()) {
        announceUpdate();
        matches.innerHTML = btn("reload", "Load the new edition to search", "link");
        return;
      }
      matches.innerHTML =
        empty("Search unavailable", "Check your connection and try again.") + btn("retrysearch", "Try again");
    }
  }
  function download(topicCsv) {
    const list = topicCsv
      ? [
          ["Topic", "Issue", "Papers", "Years", "Logic cues", ...flags, "Result", "Notes"],
          ...order.map((r) => [
            r.n[0],
            r.n[1],
            r.papers.length,
            Object.keys(r.years).length,
            r.logic,
            ...r.flags.map((b) => (b ? "Pass" : "Pending")),
            r.passAll ? "Sufficient" : "Needs evidence",
            r.n[3],
          ]),
        ]
      : [
          ["Kind", "Title", "Date", "URL"],
          ...[...saved].map((k) => {
            const x = savedRecord(k);
            return [
              { p: "Paper", g: "Repository", r: "Topic", n: "News" }[x.kind],
              x.kind === "r" ? topic(x) : x.title || x.key,
              x.date || (x.kind === "r" ? "2026-12-16" : ""),
              x.url || "",
            ];
          }),
        ];
    const csv = list
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v)
                .replace(/^[=+\-@]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }));
    a.download = "Imaging-Folio-" + (topicCsv ? "review" : "saved") + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2500);
  }
  async function citation(p) {
    const text = [
      p.authors.join(", "),
      p.title,
      p.journal,
      p.date.slice(0, 4),
      p.doi ? "https://doi.org/" + p.doi : p.url,
    ]
      .filter(Boolean)
      .join(". ");
    try {
      await navigator.clipboard.writeText(text);
      notify("Citation copied");
    } catch {
      show("Copy citation", "<p>" + E(text) + "</p>");
      const range = document.createRange();
      range.selectNodeContents($("inside"));
      let sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }
  let renderId = 0;
  async function render(up = true) {
    const id = ++renderId;
    mast();
    document.title = "Imaging Folio — " + (nav[S.view] || "Saved");
    const pending = forView(S.view).filter((k) => !loaded.has(k));
    if (pending.length) {
      $("main").innerHTML =
        `<p class="space mute" role="status">Loading ${nav[S.view] || "saved items"}…</p>`;
      try {
        await ensure(pending);
      } catch {
        // A catalog changed while this tab was open. Re-enter the requested
        // route with one coherent edition, never mix rows across publications.
        const changed = await checkEdition();
        if (id !== renderId) return;
        if (changed && !$("modal").open) return location.reload();
        if (changed) announceUpdate();
        $("main").innerHTML =
          empty(
            "This collection could not be loaded",
            "The publication may have updated. Reload to get the latest edition.",
          ) + `<div class="actionbar">${btn("reload", "Reload edition", "btn primary")}${workspace()}</div>`;
        return;
      }
      if (id !== renderId) return;
      mast();
    }

    $("main").innerHTML =
      S.view === "home"
        ? home()
        : S.view === "analysis"
          ? analysis()
          : S.view === "saved"
            ? savedView()
            : library(S.view);
    if (up) window.scrollTo(0, 0);
  }
  function exitDialog() {
    if ($("modal").open) $("modal").close();
  }
  function route(v, hash = "") {
    exitDialog();
    S.view = v;
    const dest = "#/" + (v === "home" ? "" : v) + (hash ? "/" + hash : "");
    if (location.hash !== dest) {
      try {
        history.pushState(null, "", dest);
      } catch {
        location.hash = dest;
      }
    }
    render();
  }
  function readHash() {
    if (location.hash === "#main") return;
    exitDialog();
    const [path, key, id] = location.hash.replace(/^#\/?/, "").split("/");
    const v =
      path === "github"
        ? "open"
        : path === "outlook"
          ? "analysis"
          : path === "papers" && key === "overview"
            ? "home"
            : path;
    S.view = [...Object.keys(nav), "saved"].includes(v) ? v : "home";
    if (v === "analysis") {
      S.analysis = ["main", "review", "time", "prior"].includes(key) ? key : "review";
      if (S.analysis === "main") S.main = M[+id]?.mainstream ? +id : Math.max(0, M.indexOf(mainstream[0]));
      else if (R[+id - 1]) S.topic = +id;
      S.needle = "";
      S.status = "all";
    }
    render();
  }
  function analysisRoute(section) {
    S.analysis = section;
    route(
      "analysis",
      section + (section === "main" ? "/" + S.main : section === "prior" ? "" : "/" + S.topic),
    );
  }
  function changeTopic(id, timeline = false) {
    S.topic = +id;
    S.status = "all";
    S.needle = "";
    S.sort = "rank";
    analysisRoute(timeline ? "time" : "review");
  }
  function refreshReview() {
    const list = candidates();
    if (list.length && !list.includes(section())) S.topic = list[0].id;
    $("trRows").innerHTML = rowsHtml(list);
    $("side").innerHTML = evidenceSide(list.length ? section() : null);
  }
  function resetView(view) {
    const f = state[view];
    for (const k in f)
      f[k] = k === "sort" ? { authors: "count", open: "stars" }[view] || "new" : k === "only" ? false : "";
    pages[view] = 1;
  }
  function redrawList() {
    pages[S.view] = 1;
    $("results").innerHTML = results(S.view);
  }
  function rerenderEvidence() {
    pages.evidence = 1;
    $("rvpapers").innerHTML = reviewedPapers(R[S.inReview - 1]);
  }
  window.addEventListener("hashchange", readHash);
  window.addEventListener("storage", async () => {
    saved = savedSet("saved");
    following = savedSet("follow");
    await readCollection();
    if (!$("modal").open) render(false);
  });
  let checked = client,
    checking;
  function checkEdition() {
    if (!checking) {
      checking = loadEdition(checked)
        .then((next) => {
          checked = next;
          return editionChanged(client, next);
        })
        .catch(() => null)
        .finally(() => {
          checking = undefined;
        });
    }
    return checking;
  }
  function announceUpdate() {
    if ($("refreshEdition")) return;
    const link = document.createElement("button");
    link.id = "refreshEdition";
    link.className = "link";
    link.textContent = "New edition available · Refresh";
    link.onclick = () => location.reload();
    $("mast").prepend(link);
  }
  startManifestPolling(async () => {
    const changed = await checkEdition();
    if (changed) {
      if (S.view === "home" && !$("modal").open && !window.scrollY) location.reload();
      else announceUpdate();
    }
    return changed !== null;
  });
  document.addEventListener("keydown", (e) => {
    if (
      e.key === "/" &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.target.closest("input,select,textarea") &&
      !$("modal").open
    ) {
      e.preventDefault();
      find();
    }
    if (e.key === "Enter" && e.target.id === "global") $("matches").querySelector("button")?.click();
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b) return;
    const [a, x, y] = b.dataset.a.split(":");
    switch (a) {
      case "forget":
        saved.delete(decodeURIComponent(x));
        sync();
        return render(false);
      case "reload":
        return location.reload();
      case "retrysearch":
        return searchAll();
      case "go":
        return x === "analysis" ? analysisRoute("review") : route(x);
      case "slide":
        S.slide = (S.slide + 3 + +x) % 3;
        $("cover").innerHTML = cover();
        $("cover")
          .querySelector('[data-a="slide:' + x + '"]')
          .focus({ preventScroll: true });
        break;
      case "main":
        S.main = +x;
        return analysisRoute("main");
      case "major":
        S.main = +x;
        analysisRoute("main");
        if (window.innerWidth < 980) document.getElementById("profile")?.scrollIntoView();
        break;
      case "profile":
        return mainProfile(M.find((d) => d.id === x));
      case "topic":
        changeTopic(x);
        if (innerWidth < 980) openReview(section());
        break;
      case "timeline":
      case "timepick":
        return changeTopic(x, true);
      case "analysis":
        return analysisRoute(x);
      case "status":
        S.status = x;
        render(false);
        break;
      case "pick":
        S.topic = +x;
        refreshReview();
        try {
          history.replaceState(null, "", "#/analysis/review/" + x);
        } catch {}
        if (window.innerWidth < 980) openReview(section());
        break;
      case "sort":
        S.sort = x === "rank" && S.sort === "rank" ? "least" : x;
        refreshReview();
        break;
      case "metric":
        S.metric = +x;
        $("heatview").innerHTML = heatmap();
        break;
      case "review":
        return openReview(R[+x - 1], y);
      case "rtab":
        return openReview(R[S.inReview - 1], x);
      case "paperyear":
        return openReview(section(), "papers", x);
      case "logic":
        state.evidence.logic = !state.evidence.logic;
        b.classList.toggle("onmark", state.evidence.logic);
        rerenderEvidence();
        break;
      case "prior":
        return previous(D.prior[+x]);
      case "rules":
        return rules();
      case "mainrules":
        return mainRules();
      case "integrity-help":
        return checkHelp();
      case "sources":
        return sources();
      case "find":
        return find();
      case "close":
        return exitDialog();
      case "save":
        return save(x, +y);
      case "author":
        return showAuthor(authors[+x]);
      case "cite":
        return citation(P[+x]);
      case "follow": {
        const u = authors[+x];
        if (following.has(u.name)) following.delete(u.name);
        else following.add(u.name);
        sync();
        b.outerHTML = follow(u);
        if (S.view === "authors") render(false);
        break;
      }
      case "only":
        state.authors.only = !state.authors.only;
        pages.authors = 1;
        render(false);
        break;
      case "saved":
        S.saved = x;
        pages.saved = 1;
        render(false);
        break;
      case "csv":
      case "export":
        return download(a === "csv");
      case "item":
        return item(x, +y);
      case "browse":
        resetView("papers");
        state.papers.dir = x;
        state.papers.period = "";
        return route("papers");
      case "filter": {
        const f = state[S.view],
          val = decodeURIComponent(y);
        if (!f || !(x in f)) return;
        f[x] = f[x] === val ? "" : val;
        pages[S.view] = 1;
        render();
        break;
      }
      case "reset":
        resetView(S.view);
        render();
        break;
      case "page":
        pages[x] += +y;
        if (x === "evidence") {
          $("rvpapers").innerHTML = reviewedPapers(R[S.inReview - 1]);
          $("modal").scrollTop = 0;
        } else render();
        break;
    }
  });
  document.addEventListener("input", (e) => {
    let { id, value } = e.target;
    if (id === "q") {
      state[S.view].q = value;
      redrawList();
    }
    if (id === "needle") {
      S.needle = value;
      refreshReview();
    }
    if (id === "global") searchAll();
    if (id === "paperq") {
      state.evidence.q = value;
      rerenderEvidence();
    }
  });
  document.addEventListener("change", (e) => {
    const { id, value } = e.target;
    if (id === "timerow") return changeTopic(value, true);
    if (id === "paperYear") {
      state.evidence.year = value;
      return rerenderEvidence();
    }
    if (e.target.tagName === "SELECT" && state[S.view] && Object.hasOwn(state[S.view], id)) {
      state[S.view][id] = value;
      redrawList();
      if (id === "integrity") $("integrity")?.focus({ preventScroll: true });
    }
  });
  $("modal").addEventListener("click", (e) => {
    if (e.target === $("modal")) {
      const b = e.target.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
        exitDialog();
    }
  });
  readHash();
}
void start();
