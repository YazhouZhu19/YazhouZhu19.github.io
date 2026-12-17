import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  Database,
  FileText,
  Layers,
  Maximize,
  Minimize,
  Orbit,
  Radar,
  ChartNoAxesColumn,
  CalendarDays,
  Spline,
  Type,
  BookOpen,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { Explorer, locationOf, type Selection } from "./Explorer";
import { MapView } from "./MapView";
import { colors, type World } from "./cartography";
import {
  cityNetwork,
  dateLabel,
  directions,
  format,
  matches,
  metrics,
  names,
  rankHubs,
  readOptions,
  summarize,
  type Index,
  type Options,
  type Tab,
} from "./model";
import "./style.css";

import type { Sync } from "./sync";
type View = { selection?: Selection; tab: Tab };
const here = new URL(location.href);
const offline = here.protocol === "file:";
export const folio =
  (offline ? "https://yazhouzhu19.github.io/research-monitor/" : import.meta.env.BASE_URL) + "en/";
const icons = { papers: FileText, institutions: Building2, teams: Users };
const periods = [
  ["30d", "30D"],
  ["90d", "90D"],
  ["365d", "1Y"],
  ["", "All"],
];

function Clock() {
  const [time, tick] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => tick(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time>UTC {time.toISOString().slice(11, 19)}Z</time>;
}
function Brand() {
  return (
    <a href={folio} className="brand" title="Imaging Folio home">
      <Orbit />
      <div>
        <h1>Research Atlas</h1>
        <span>Imaging Folio</span>
      </div>
    </a>
  );
}
function Methods({ index, close }: { index: Index; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const { data } = index;
  const pct = ((100 * data.papers.length) / data.total).toFixed(1);
  return (
    <dialog
      ref={ref}
      aria-labelledby="methods"
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <article>
        <button className="close" onClick={close} title="Close">
          <X />
        </button>
        <div className="eyebrow">
          <Database /> {dateLabel(data.asOf)} edition
        </div>
        <h2 id="methods">Data & methods</h2>
        <p>
          Of {format(data.total)} Imaging Folio papers, {format(data.papers.length)} have an author
          affiliation that could be matched to a city and institution. The other{" "}
          {format(data.total - data.papers.length)} remain in Folio. This gives {pct}% coverage. Coverage
          varies by source.
        </p>
        <h3>Location evidence</h3>
        <p>
          {format(data.coverage?.external ?? 0)} mapped papers use supplementary bylines from OpenAlex or
          Crossref, matched by publication ID. Where an identifier links to a later publication, authors and
          institutions may differ. Institution coordinates can point to a main campus.{" "}
          {format(data.coverage?.inferred ?? 0)} papers rely entirely on cities inferred from the same
          institution name appearing in a single city on at least three other papers. These sets may overlap.
          Open any paper to inspect the evidence for each affiliation.
        </p>
        <h3>Publication updates</h3>
        <p>
          {offline
            ? "This file contains a fixed local edition."
            : "The map checks the Folio release on open, on return to the tab and every five minutes. It keeps the last usable edition when verification fails. Snapshot indicates the local copy."}{" "}
          This edition was generated {new Date(data.generatedAt).toISOString().slice(0, 16).replace("T", " ")}{" "}
          UTC.
        </p>
        <h3>How to explore</h3>
        <p>
          Drag to rotate, scroll or pinch to zoom, and select a city to explore its institutions, authors and
          papers. With the map focused, use the arrow keys to pan, + and − to zoom and R to reset. Search
          matches titles, paper IDs, author names, institutions and places. A byline match shows only the
          matching affiliations. In a city’s Links tab, the map shows shared papers across all their mapped
          locations. Selecting a partner outside the search clears the search text.
        </p>
        <h3>Locations and links</h3>
        <p>
          Points represent cities. Locations may be approximate city centres or institution coordinates. Name
          variants can split an institution or merge similar names. Counts are distinct within each place, so
          a paper can appear in several cities. Curves show a selection of city pairs on shared papers. They
          include authors with multiple affiliations.
        </p>
        <h3>Teams and dates</h3>
        <p>
          Teams are inferred groups of at least two named coauthors sharing an institution on two or more
          papers in the edition. Groups may overlap, and names can coincide. They do not establish lab
          membership or leadership. Filters show groups with at least one matching paper. The timeline counts
          publications per month. The latest month may be partial.
        </p>
        <p className="sources">
          Sources include{" "}
          <a href={folio} target="_blank" rel="noreferrer">
            Imaging Folio
          </a>
          ,{" "}
          <a href="https://openalex.org/" target="_blank" rel="noreferrer">
            OpenAlex
          </a>
          ,{" "}
          <a href="https://www.crossref.org/" target="_blank" rel="noreferrer">
            Crossref
          </a>
          , adapted city data from{" "}
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
            GeoNames
          </a>{" "}
          (
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
          ) and{" "}
          <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
            Natural Earth
          </a>{" "}
          boundaries. City matches and boundaries are approximate.
        </p>
      </article>
    </dialog>
  );
}
export function App({ index, world, sync }: { index: Index; world: World; sync: Sync }) {
  const here = new URL(location.href);
  const { data, months } = index;
  useEffect(() => {
    if (typeof requestIdleCallback !== "function") return;
    let job = requestIdleCallback(warm);
    function warm() {
      if (!index.warmSearch()) job = requestIdleCallback(warm);
    }
    return () => cancelIdleCallback(job);
  }, [index]);
  const [opt, setOpt] = useState(() => readOptions(here.searchParams, months));
  const { period, direction, query, metric, flat, labels, links } = opt;
  const { result, histogram } = useMemo(() => matches(index, query, direction), [index, query, direction]);
  const results = useMemo(() => summarize(index, result, period), [index, result, period]);
  const hubs = useMemo(() => rankHubs(results, metric), [results, metric]);
  const [trail, setTrail] = useState<View[]>(() => {
    const place = here.searchParams.get("place");
    const id = place
      ? data.cities.findIndex((c) => [c.lat, c.lon].join(",") === place)
      : Number(here.searchParams.get("city"));
    const initial: View[] = [{ tab: "cities" }];
    if ((place || here.searchParams.has("city")) && hubs.some((h) => h.city === id))
      initial.push({
        tab: metric === "teams" ? "teams" : "institutions",
        selection: { kind: "city", city: id },
      });
    return initial;
  });
  const { selection, tab } = trail.at(-1)!;
  const city = locationOf(data, selection);
  const focus = city ?? (query.trim() && hubs.length ? hubs[0].city : null);
  const [methods, showMethods] = useState(false),
    [full, setFull] = useState(false),
    [hidden, hide] = useState(!selection && !query);
  const [layers, toggle] = useState(false),
    [timeline, setTime] = useState(false),
    [density, setDensity] = useState(() => here.searchParams.get("mode") === "heat");
  const [playing, play] = useState(false),
    [resetKey, reset] = useState(0);
  const [searching, setSearching] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  const showNetwork = tab === "links" || selection?.kind === "link";
  const network = useMemo(
    () => (showNetwork && city !== null ? cityNetwork(index, results, city) : results),
    [index, results, city, showNetwork],
  );
  const scene = useMemo(() => {
    const partner = selection?.kind === "link" ? selection.other : null;
    const edges =
      partner === null
        ? network.links
        : network.links.filter((l) => (l.a === city && l.b === partner) || (l.b === city && l.a === partner));
    const points = showNetwork ? rankHubs(network, "papers") : hubs;
    return {
      world,
      drawer: !hidden,
      density,
      cities: data.cities,
      hubs: partner === null ? points : points.filter((h) => h.city === partner || h.city === city),
      links: links ? edges : [],
      metric: showNetwork ? ("papers" as const) : metric,
      flat,
      labels,
      focus,
      partner,
    };
  }, [
    world,
    hidden,
    density,
    data,
    hubs,
    network,
    showNetwork,
    metric,
    flat,
    labels,
    links,
    focus,
    selection,
    city,
  ]);
  const filtered = !!(period || direction || query);
  const peak = Math.max(1, ...histogram);
  const layerColor = colors[metric];
  const [hoverMonth, hover] = useState<number | null>(null);
  const selected = months.indexOf(period);
  const change = (patch: Partial<Options>) => setOpt((prev) => ({ ...prev, ...patch }));
  const clear = () => setTrail([{ tab: "cities" }]);
  function back() {
    if (trail.length > 1) setTrail(trail.slice(0, -1));
  }
  function filter(patch: Partial<Options>, auto = false) {
    if (!auto) play(false);
    change(patch);
    setTrail([{ tab: trail[0].tab }]);
  }
  function open(item: Selection) {
    play(false);
    hide(false);
    toggle(false);
    setTime(false);
    if (item.kind === "city" && !results.hubs.some((h) => h.city === item.city)) change({ query: "" });
    const next: View = {
      selection: item,
      tab: item.kind === "city" ? (metric === "teams" ? "teams" : "institutions") : "papers",
    };
    if (item.kind === "city") setTrail([trail[0], next]);
    else setTrail([...trail, next]);
  }
  function resetAll() {
    play(false);
    clear();
    setOpt(readOptions(new URLSearchParams(), months));
    reset((n) => n + 1);
    setDensity(false);
  }
  function find() {
    toggle(false);
    play(false);
    setTime(false);
    hide(false);
    setSearching(true);
    requestAnimationFrame(() => search.current?.focus());
  }
  function fullscreenAction() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (document.fullscreenEnabled) void document.documentElement.requestFullscreen();
  }
  function toggleLayers() {
    toggle(!layers);
    play(false);
    if (window.innerWidth < 1080) hide(true);
    setTime(false);
  }
  function toggleTimeline() {
    if (timeline) play(false);
    setTime(!timeline);
    toggle(false);
    if (window.innerWidth < 1080) hide(true);
  }
  function explore() {
    toggle(false);
    play(false);
    setTime(false);
    hide(!hidden);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (methods || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "/" && document.activeElement !== search.current) {
        e.preventDefault();
        find();
      }
      if (
        document.activeElement !== search.current &&
        !(document.activeElement instanceof HTMLSelectElement)
      ) {
        if (e.key.toLowerCase() === "f") fullscreenAction();
        if (e.key.toLowerCase() === "r" && !e.defaultPrevented) reset((n) => n + 1);
      }
      if (e.key === "Escape") {
        if (searching) {
          search.current?.blur();
          setSearching(false);
        } else if (layers) toggle(false);
        else if (timeline) toggleTimeline();
        else if (selection) back();
        else if (!hidden) hide(true);
        else if (filtered) resetAll();
      }
    }
    function fullscreen() {
      setFull(!!document.fullscreenElement);
    }

    document.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", fullscreen);

    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", fullscreen);
    };
  });
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (selected === months.length - 1) play(false);
      else filter({ period: months[selected + 1] }, true);
    }, 1350);
    return () => window.clearTimeout(timer);
  }, [playing, selected]);
  useEffect(() => {
    const url = new URL(location.href);
    url.search = "";
    const values = {
      metric: metric === "papers" ? "" : metric,
      period,
      direction,
      view: flat ? "map" : "",
      q: query,
      place: city === null ? "" : [data.cities[city].lat, data.cities[city].lon].join(","),
      mode: density ? "heat" : "",
    };
    for (const [k, v] of Object.entries(values)) if (v) url.searchParams.set(k, v);
    if (!labels || !links)
      url.searchParams.set(
        "layers",
        [labels ? "labels" : "", links ? "links" : ""].filter(Boolean).join(","),
      );
    if (!offline && url.href !== location.href) history.replaceState(null, "", url);
  }, [opt, city, density]);
  const month = hoverMonth ?? selected;
  const syncTitle = offline
    ? "Embedded offline edition"
    : sync.status === "Synced"
      ? "Verified against Imaging Folio. Check again"
      : "Showing the last available edition. Check again";
  const layerCount = 1 + Number(links) + Number(labels);
  const status = (
    <button
      title={syncTitle}
      disabled={offline || sync.status === "Checking"}
      className={"sync " + sync.status}
      onClick={sync.refresh}
    >
      {sync.status}
    </button>
  );
  const methodsButton = (
    <button title="Data & methods" onClick={() => showMethods(true)}>
      <Database />
      <span>Data</span>
    </button>
  );
  const layerButton = (
    <button title="Map layers" aria-expanded={layers} onClick={toggleLayers}>
      <Layers />
      <span>Layers</span>
      <b>{layerCount}</b>
    </button>
  );
  const searchButton = (
    <button title="Search" onClick={find}>
      <Search />
      <span>Search</span>
    </button>
  );
  const exploreButton = (
    <button title="Show explorer" aria-expanded={!hidden} onClick={explore}>
      <ChartNoAxesColumn />
      <span>Explorer</span>
    </button>
  );
  const dateButton = (
    <button title="Publication timeline" aria-expanded={timeline} onClick={toggleTimeline}>
      <CalendarDays />
      <span>Time</span>
    </button>
  );
  return (
    <div
      className={"app" + (hidden ? "" : " drawer") + (timeline ? " withTime" : "")}
      style={{ "--metric": layerColor } as React.CSSProperties}
    >
      <main aria-label="Research Atlas">
        <MapView
          scene={scene}
          setFlat={(flat) => change({ flat })}
          setDensity={setDensity}
          select={(city) => open({ kind: "city", city })}
          resetKey={resetKey}
        />
        <header>
          <Brand />
          <div className="stats">
            <Clock />
            <span>Status {status}</span>
            <span>
              <b>{layerCount}</b> Layers
            </span>
            <span>
              <strong>{format(results[metric].length)}</strong> {names[metric]}
            </span>
            <span>
              <b>{format(hubs.length)}</b> Cities
            </span>
            <span>{data.asOf}</span>
          </div>
          <div className="actions">
            <button
              title="Explore research"
              onClick={() => {
                if (hidden) explore();
                else hide(true);
              }}
            >
              <PanelRightOpen />
              Explore
            </button>
            <a href={folio} title="Back to Folio" aria-label="Back to Folio">
              <ArrowLeft /> Folio
            </a>
          </div>
        </header>
        <nav className="rail" aria-label="Research layers">
          {layerButton}
          {metrics.map((id) => {
            const Icon = icons[id];
            return (
              <button
                key={id}
                title={names[id] + " per city"}
                aria-pressed={metric === id}
                onClick={() => {
                  change({ metric: id });
                  clear();
                }}
              >
                <Icon />
                {metric === id && <b>1</b>}
              </button>
            );
          })}
          <i />
          <button title="Collaboration links" aria-pressed={links} onClick={() => change({ links: !links })}>
            <Spline />
            {links && <b>1</b>}
          </button>
          <button title="City names" aria-pressed={labels} onClick={() => change({ labels: !labels })}>
            <Type />
            {labels && <b>1</b>}
          </button>
          <i />
          <button title="Filter directions" onClick={toggleLayers} aria-pressed={!!direction}>
            <SlidersHorizontal />
          </button>
        </nav>
        <nav className="dock" aria-label="Map tools">
          <button
            className="radar"
            title="Recenter map"
            onClick={() => {
              clear();
              reset((n) => n + 1);
            }}
          >
            <Radar />
          </button>
          {exploreButton}
          {searchButton}
          {dateButton}
          <i />
          {methodsButton}
          {document.fullscreenEnabled && (
            <button title={full ? "Exit fullscreen" : "Fullscreen"} onClick={fullscreenAction}>
              {full ? <Minimize /> : <Maximize />}
            </button>
          )}
        </nav>
        {layers && (
          <section className="layers">
            <div className="layerTitle">
              Map layers
              <button title="Close layers" onClick={() => toggle(false)}>
                <X />
              </button>
            </div>
            <div className="select">
              <SlidersHorizontal />
              <span title={directions[direction]}>{directions[direction] || "All directions"}</span>
              <ChevronDown />
              <select
                aria-label="Research direction"
                value={direction}
                onChange={(e) => filter({ direction: e.target.value })}
              >
                <option value="">All directions</option>
                {Object.entries(directions).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="layerBody">
              {metrics.map((id) => {
                const Icon = icons[id];
                return (
                  <button
                    key={id}
                    className="metric"
                    aria-pressed={metric === id}
                    style={{ "--tone": colors[id] } as React.CSSProperties}
                    onClick={() => {
                      change({ metric: id });
                      clear();
                      if (window.innerWidth < 760) {
                        hide(false);
                        toggle(false);
                      }
                    }}
                  >
                    <Icon />
                    {names[id]}
                    <b>{format(results[id].length)}</b>
                    <i>{id === metric && <Check />}</i>
                  </button>
                );
              })}
              <div className="divider" />
              <button
                className="toggle"
                role="switch"
                aria-checked={links}
                onClick={() => change({ links: !links })}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M3 17Q12 -4 21 17" />
                  <circle cx="3" cy="17" r="2" />
                  <circle cx="21" cy="17" r="2" />
                </svg>
                Collaboration
                <i />
              </button>
              <button
                className="toggle"
                role="switch"
                aria-checked={labels}
                onClick={() => change({ labels: !labels })}
              >
                <span>Aa</span>City labels
                <i />
              </button>
              <div className="key">
                <span>{names[metric]} per city</span>
                <div>
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            </div>
          </section>
        )}
        {filtered && (
          <button className="resetFilters" onClick={resetAll}>
            <RotateCcw /> <span>{[query, directions[direction], period].filter(Boolean).join(" · ")}</span>{" "}
            Clear filters
          </button>
        )}
        {!hubs.length && (
          <div className="noData">
            No mapped {names[metric].toLowerCase()} for this view.
            <button onClick={resetAll}>Reset view</button>
          </div>
        )}
        {timeline && (
          <div className="timeline">
            <button
              className="play"
              onClick={() => {
                if (!playing && (selected < 0 || selected === 11)) filter({ period: months[0] }, true);
                play(!playing);
              }}
              title={playing ? "Pause timeline" : "Play monthly timeline"}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <div className="timelineTitle">
              <span className="eyebrow">Published</span>
              <strong>
                {month >= 0
                  ? dateLabel(months[month] + "-01", true)
                  : period
                    ? "Last " + parseInt(period) + " days"
                    : "All dates"}
              </strong>
            </div>
            <div className="chart" onMouseLeave={() => hover(null)}>
              {months.map((m, i) => {
                const title = dateLabel(m + "-01", true) + " · " + format(histogram[i]) + " papers";
                return (
                  <button
                    key={m}
                    title={title}
                    aria-label={title}
                    onMouseEnter={() => hover(i)}
                    onClick={() => filter({ period: m === period ? "" : m })}
                    aria-pressed={period === m}
                  >
                    <span className="bar">
                      <i style={{ height: Math.max(histogram[i] ? 3 : 1, (30 * histogram[i]) / peak) }} />
                    </span>
                    <span>{dateLabel(m + "-01", true).slice(0, 3)}</span>
                  </button>
                );
              })}
            </div>
            <div className="ranges">
              {periods.map(([id, label]) => (
                <button aria-pressed={period === id} key={id} onClick={() => filter({ period: id })}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {!hidden && (
          <div className="researchPane">
            <div className="finder">
              <div className={"search" + (searching ? " searching" : "")}>
                <Search />
                <input
                  type="search"
                  aria-label="Search research"
                  value={query}
                  placeholder="Search papers, people or places"
                  maxLength={120}
                  ref={search}
                  onChange={(e) => filter({ query: e.target.value })}
                  onFocus={() => setSearching(true)}
                  onBlur={() => setSearching(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && hubs.length) {
                      e.currentTarget.blur();
                      open({ kind: "city", city: hubs[0].city });
                    }
                  }}
                />
                {query || searching ? (
                  <button
                    title="Clear search"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      filter({ query: "" });
                      search.current?.blur();
                    }}
                  >
                    <X />
                  </button>
                ) : (
                  <kbd>/</kbd>
                )}
              </div>
              <button className="dismiss" title="Close panel" onClick={() => hide(true)}>
                <X />
              </button>
            </div>
            <Explorer
              data={data}
              results={results}
              network={network}
              hubs={hubs}
              metric={metric}
              current={selection}
              tab={tab}
              changeTab={(tab) => setTrail([...trail.slice(0, -1), { selection, tab }])}
              open={open}
              back={back}
              clear={clear}
              collapse={() => hide(true)}
              reset={resetAll}
              filtered={filtered}
            />
          </div>
        )}
        <div className="shortcuts">
          Press <b>/</b> search · <b>F</b> fullscreen · <b>R</b> reset view
        </div>
      </main>
      <footer>
        <button onClick={() => showMethods(true)}>
          <BookOpen /> Methods
        </button>
        <button
          className="feedTitle"
          onClick={() => {
            hide(false);
            play(false);
            setTrail([{ tab: "papers" }]);
            toggle(false);
            setTime(false);
          }}
        >
          Latest papers
        </button>
        <div className="feed">
          <div>
            {results.papers.slice(0, 10).map((p) => (
              <button
                key={p.id}
                title={p.title}
                onClick={() => open({ kind: "paper", paper: p, city: null })}
              >
                <b>{p.source}</b>
                <span>{p.title}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="coverage" title="Share of all Folio papers mapped">
          {((100 * data.papers.length) / data.total).toFixed(1)}% mapped
        </div>
      </footer>
      <nav className="mobile" aria-label="Atlas tools">
        {layerButton}
        {searchButton}
        {exploreButton}
        {dateButton}
        {methodsButton}
      </nav>
      {methods && <Methods index={index} close={() => showMethods(false)} />}
    </div>
  );
}
