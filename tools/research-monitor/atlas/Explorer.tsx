import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Earth,
  MapPin,
  PanelRightClose,
  SearchX,
  X,
} from "lucide-react";
import {
  format,
  dateLabel,
  directions,
  names,
  type Atlas,
  type Hub,
  type Paper,
  type Tab,
  type Metric,
  type Summary,
} from "./model";
import type { Team } from "../lib/atlas-teams";

export type Selection =
  | { kind: "city"; city: number }
  | { kind: "institution"; id: number }
  | { kind: "team"; team: Team }
  | { kind: "paper"; paper: Paper; city: number | null }
  | { kind: "link"; city: number; other: number };
export function locationOf(data: Atlas, selection?: Selection) {
  if (!selection) return null;
  if (
    selection.kind === "city" ||
    selection.kind === "link" ||
    (selection.kind === "paper" && selection.city !== null)
  )
    return selection.city;
  const id =
    selection.kind === "institution"
      ? selection.id
      : selection.kind === "team"
        ? selection.team.institution
        : selection.paper.groups[0].institution;
  return data.institutions[id].city;
}

type Props = {
  data: Atlas;
  results: Summary;
  network: Summary;
  hubs: Hub[];
  metric: Metric;
  tab: Tab;
  changeTab: (tab: Tab) => void;
  current?: Selection;
  open: (item: Selection) => void;
  back: () => void;
  clear: () => void;
  collapse: () => void;
  reset: () => void;
  filtered: boolean;
};
export function Explorer({
  data,
  results,
  network,
  hubs,
  metric,
  tab,
  changeTab,
  current,
  open,
  back,
  clear,
  collapse,
  reset,
  filtered,
}: Props) {
  const [limit, setLimit] = useState(30);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setLimit(30);
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [current, tab, results, metric]);
  const { cities, institutions } = data;
  const city = locationOf(data, current);
  const place = city !== null ? cities[city] : null;
  const hub = results.hubs.find((h) => h.city === city);
  const org =
    current?.kind === "institution" ? current.id : current?.kind === "team" ? current.team.institution : null;
  const scope = hub || results;
  const cityLine = (id: number) => cities[id].name + ", " + cities[id].country;
  const toCity = (id: number) => (
    <button className="textLink" onClick={() => open({ kind: "city", city: id })}>
      <MapPin />
      {cityLine(id)}
    </button>
  );
  const openOrg = (id: number) => (
    <button className="textLink" onClick={() => open({ kind: "institution", id })}>
      {institutions[id].name}
      <ChevronRight />
    </button>
  );
  const paperRow = (p: Paper) => (
    <button className="record" key={p.id} onClick={() => open({ kind: "paper", paper: p, city })}>
      <span className="meta">
        {dateLabel(p.date)} · {p.source}
      </span>
      <strong>{p.title}</strong>
      <span className="sub">
        {p.directions
          .map((d) => directions[d])
          .filter(Boolean)
          .join(" · ")}
      </span>
    </button>
  );
  const teamRow = (team: Team, i: number) => (
    <button key={i} className="record" onClick={() => open({ kind: "team", team })}>
      <span className="meta">
        {team.authors.length} authors · {format(team.papers.length)}{" "}
        {team.papers.length === 1 ? "paper" : "papers"}
      </span>
      <strong>
        {team.authors.slice(0, 3).join(" · ")}
        {team.authors.length > 3 ? " +" + (team.authors.length - 3) : ""}
      </strong>
      <span className="sub">
        {institutions[team.institution].name} · {cities[institutions[team.institution].city].name}
      </span>
    </button>
  );
  const instRow = (id: number) => (
    <button className="record org" key={id} onClick={() => open({ kind: "institution", id })}>
      <span>
        <strong>{institutions[id].name}</strong>
        <span className="sub">{cityLine(institutions[id].city)}</span>
      </span>
      <b>{format(results.byInstitution.get(id)!.length)}</b>
      <ChevronRight />
    </button>
  );
  const cityRow = (h: Hub, i: number) => (
    <button key={h.city} className="city" onClick={() => open({ kind: "city", city: h.city })}>
      <span className="rank">{String(i + 1).padStart(2, "0")}</span>
      <span className="place">
        <strong>{cities[h.city].name}</strong>
        <span>{cities[h.city].country}</span>
      </span>
      <span className="rankValue">
        {format(h[metric].length)}
        <i>
          <i style={{ width: (100 * h[metric].length) / hubs[0][metric].length + "%" }} />
        </i>
      </span>
      <ChevronRight />
    </button>
  );
  function list<T>(rows: T[], render: (entry: T, i: number) => ReactNode, label: string, unit = "") {
    return (
      <>
        <div className="listHeader">
          <span>
            {format(rows.length)} {label}
          </span>
          <span>{unit}</span>
        </div>
        {!rows.length ? (
          <div className="empty">
            <SearchX />
            <p>
              {tab === "links"
                ? "No linked cities in this view."
                : tab === "teams" || metric === "teams"
                  ? "No matching coauthor groups."
                  : "No mapped results."}
            </p>
            {filtered && (
              <button className="textLink" onClick={reset}>
                Clear filters
              </button>
            )}
          </div>
        ) : (
          rows.slice(0, limit).map(render)
        )}
        {rows.length > limit && (
          <button className="more" onClick={() => setLimit((l) => l + 30)}>
            Show more
          </button>
        )}
      </>
    );
  }
  let header: ReactNode, body: ReactNode;
  if (current?.kind === "paper") {
    const paper = data.papers.find((p) => p.id === current.paper.id)!;
    header = (
      <>
        <p className="meta">
          {paper.source} · {dateLabel(paper.date)}
        </p>
        <h2 className="paperTitle">{paper.title}</h2>
        <a className="sourceLink" target="_blank" rel="noopener noreferrer" href={paper.url}>
          Read original paper
          <ArrowUpRight />
        </a>
      </>
    );
    body = list(
      paper.groups,
      (g, i) => (
        <section className="credit" key={i}>
          {results.byInstitution.has(g.institution) ? (
            openOrg(g.institution)
          ) : (
            <strong>{institutions[g.institution].name}</strong>
          )}
          <p className="sub">{cityLine(institutions[g.institution].city)}</p>
          <p className="evidence">
            {paper.enrichment || "Folio byline"}
            {g.inferred && " · City inferred from other papers"}
          </p>
          <p>{g.authors.join(", ")}</p>
        </section>
      ),
      "mapped affiliations",
    );
  } else if (current?.kind === "link") {
    const other = cities[current.other];
    const papers = network.papers.filter((p) =>
      p.groups.some((g) => institutions[g.institution].city === current.other),
    );
    header = (
      <>
        <p className="meta">Shared publications</p>
        <h2>
          {place!.name} &amp; {other.name}
        </h2>
        {toCity(current.other)}
      </>
    );
    body = list(papers, paperRow, "shared papers", "Latest first");
  } else if (org !== null) {
    const isTeam = current?.kind === "team";
    const papers = results.byInstitution
      .get(org)!
      .filter((p) => !isTeam || current.team.papers.includes(p.id));
    const teams = scope.teams.filter((t) => t.institution === org);
    header = (
      <>
        {toCity(city!)}
        <h2>{isTeam ? "Coauthor group" : institutions[org].name}</h2>
        {isTeam ? (
          <>
            {openOrg(org)}
            <p className="members">{current.team.authors.join(" · ")}</p>
            <p className="sub">Inferred from shared bylines in this edition.</p>
          </>
        ) : (
          <p className="sub">
            {format(papers.length)} papers · {format(teams.length)} coauthor groups
          </p>
        )}
      </>
    );
    body = isTeam ? (
      list(papers, paperRow, "matching papers")
    ) : (
      <>
        <div className="tabs">
          {(["papers", "teams"] as const).map((t) => (
            <button key={t} aria-pressed={t === tab} onClick={() => changeTab(t)}>
              {names[t]}
            </button>
          ))}
        </div>
        {tab === "teams"
          ? list(teams, teamRow, "coauthor groups")
          : list(papers, paperRow, "papers", "Latest first")}
      </>
    );
  } else {
    const partners = hub
      ? network.links
          .filter((l) => l.a === city || l.b === city)
          .map((l) => ({ other: l.a === city ? l.b : l.a, count: l.count }))
      : [];
    const tabs: Tab[] = hub
      ? ["institutions", "teams", "papers", "links"]
      : ["cities", "institutions", "teams", "papers"];
    header = (
      <>
        <h2>{place ? place.name : "Worldwide"}</h2>
        <p className="sub">
          {place
            ? place.country + " · " + format(scope.papers.length) + " papers"
            : format(results.hubs.length) + " cities · " + format(results.countries) + " countries & regions"}
        </p>
      </>
    );
    body = (
      <>
        <div className="tabs">
          {tabs.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => changeTab(t)}>
              {names[t]}
            </button>
          ))}
        </div>
        {tab === "cities" ? (
          list(hubs, cityRow, "cities", names[metric])
        ) : tab === "links" ? (
          <>
            <p className="note">The map shows papers from this city and their coauthor locations.</p>
            {list(
              partners,
              ({ other, count }) => (
                <button
                  className="record org"
                  key={other}
                  onClick={() => open({ kind: "link", city: city!, other })}
                >
                  <span>
                    <strong>{cities[other].name}</strong>
                    <span className="sub">{cities[other].country}</span>
                  </span>
                  <b>{format(count)}</b>
                  <ChevronRight />
                </button>
              ),
              "linked cities",
              "Shared papers",
            )}
          </>
        ) : tab === "institutions" ? (
          list(scope.institutions, instRow, "institutions", "Papers")
        ) : tab === "teams" ? (
          <>
            <p className="note">Inferred from repeated coauthorship at one institution.</p>
            {list(scope.teams, teamRow, "groups")}
          </>
        ) : (
          list(scope.papers, paperRow, "papers", "Latest first")
        )}
      </>
    );
  }
  return (
    <aside className="explorer" aria-label="Explore research">
      <div className="panelTop">
        {current ? (
          <>
            <button className="back" onClick={back}>
              <ArrowLeft /> Back
            </button>
            <button className="clearPlace" onClick={clear} title="Clear selection">
              <X />
            </button>
          </>
        ) : (
          <>
            <span className="eyebrow">
              <Earth />
              Explorer
            </span>
            <button className="collapse" onClick={collapse} title="Hide explorer">
              <PanelRightClose />
            </button>
          </>
        )}
      </div>
      <div className="scroll" ref={scroll}>
        <div className="scope">{header}</div>
        {body}
      </div>
    </aside>
  );
}
