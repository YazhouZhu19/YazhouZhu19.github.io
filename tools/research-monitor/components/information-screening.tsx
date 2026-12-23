import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "./locale-provider";
import { useSignalsAccess } from "./signals-context";
import type { Paper } from "@/lib/types";
import type { ResearchSignal } from "@/lib/research-signals";
import type { PaperScreening, ScreeningText } from "@/lib/information-screening";
import { loadPublicationIndex } from "@/lib/publication-index";
import "@/styles/information-screening.css";

type Props = {
  papers: Paper[];
  candidates: Paper[];
  signals: ResearchSignal[];
  onPaper: (paper: Paper) => void;
};
const dimensions = ["history", "crossSource", "priorWork", "logic", "integrity"] as const;
type Dimension = (typeof dimensions)[number];
const titles: Record<Dimension, ScreeningText> = {
  history: { zh: "历史记录", en: "Library history" },
  crossSource: { zh: "跨来源关联", en: "Cross-source links" },
  priorWork: { zh: "早期相关工作", en: "Earlier related work" },
  logic: { zh: "研究逻辑线索", en: "Research logic cues" },
  integrity: { zh: "论文核查", en: "Integrity checks" },
};
const labels: Record<Dimension, Record<string, ScreeningText>> = {
  history: {
    new: { zh: "窗口内首次收录", en: "First collected in window" },
    known: { zh: "此前已收录", en: "Previously collected" },
    "related-version": { zh: "同作品其他记录", en: "Other records of this work" },
    unknown: { zh: "收录时间未知", en: "Collection date unknown" },
  },
  crossSource: {
    linked: { zh: "找到显式关联", en: "Explicit links found" },
    none: { zh: "已载入资料中未找到关联", en: "No links in loaded records" },
    incomplete: { zh: "跨源检查未完成", en: "Cross-source check incomplete" },
  },
  priorWork: {
    candidates: { zh: "有早期工作可对照", en: "Earlier works to compare" },
    none: { zh: "未检索到比较对象", en: "No comparison retrieved" },
  },
  logic: {
    review: { zh: "有论证线索需复核", en: "Claims need review" },
    insufficient: { zh: "摘要线索不足", en: "Insufficient abstract cues" },
    "cues-found": { zh: "已提取摘要线索", en: "Abstract cues extracted" },
  },
  integrity: {
    retracted: { zh: "已撤稿", en: "Retracted" },
    notice: { zh: "出版通知或状态标记", en: "Publication notice or label" },
    review: { zh: "需人工复核", en: "Needs review" },
    context: { zh: "正文已说明分组", en: "Split clarified in paper" },
    unflagged: { zh: "未触发核查规则", en: "No flags found" },
    unknown: { zh: "信息不足或未检查", en: "Insufficient data or unchecked" },
  },
};
const emptyFilters: Record<Dimension, string> = {
  history: "all",
  crossSource: "all",
  priorWork: "all",
  logic: "all",
  integrity: "all",
};

export function InformationScreening(props: Props) {
  const { locale } = useI18n();
  const ui = (zh: string, en: string) => (locale === "en" ? en : zh);
  const t = (value: ScreeningText) => (locale === "en" ? value.en : value.zh);
  const [open, setOpen] = useState(false);
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [since, setSince] = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [results, setResults] = useState<PaperScreening[] | null>(null);
  const [cleaned, setCleaned] = useState(false);
  const [missingReport, setMissingReport] = useState(false);
  const [indexDate, setIndexDate] = useState<string>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(false);
  const [filters, setFilters] = useState(emptyFilters);
  const [limit, setLimit] = useState(20);
  const worker = useRef<Worker | null>(null);
  const { papers, candidates, signals } = props;
  const sourceAccess = useSignalsAccess();
  const loaded = sourceAccess?.loaded ?? { github: false, news: false };
  const sourcesLoading = sourceAccess?.loading ?? false;
  const sourcesError = sourceAccess?.error ?? false;
  async function loadSources() {
    if (!sourceAccess) return;
    try {
      await sourceAccess.ensureKind("github");
      await sourceAccess.ensureKind("news");
    } catch {
      setError(true);
    }
  }
  const byId = useMemo(() => new Map(papers.map((paper) => [paper.id, paper])), [papers]);
  // A result is valid only for the exact inputs used to compute it.
  useEffect(() => {
    worker.current?.terminate();
    worker.current = null;
    setResults(null);
    setRunning(false);
    setError(false);
    setLimit(20);
    return () => {
      worker.current?.terminate();
      worker.current = null;
    };
  }, [papers, candidates, signals, loaded.github, loaded.news, since, asOf]);
  const visible = useMemo(
    () =>
      (results ?? []).filter((result) =>
        dimensions.every((dimension) => {
          const filter = filters[dimension];
          if (dimension === "integrity" && ["image", "reference", "repro"].includes(filter))
            return result.integrity.findings.some((f) => f.id === filter);
          if (dimension === "integrity" && filter === "exclude-retracted")
            return result.integrity.state !== "retracted";
          return filter === "all" || result[dimension].state === filter;
        }),
      ),
    [results, filters],
  );
  const validDates =
    [since, asOf].every((value) => {
      const stamp = Date.parse(`${value}T00:00:00Z`);
      return (
        /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        Number.isFinite(stamp) &&
        new Date(stamp).toISOString().slice(0, 10) === value
      );
    }) &&
    since <= asOf &&
    asOf <= new Date().toISOString().slice(0, 10);
  async function run() {
    worker.current?.terminate();
    setResults(null);
    setError(false);
    setRunning(true);
    setLimit(20);
    try {
      const current = new Worker(new URL("../lib/information-screening-worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = current;
      current.onmessage = (event: MessageEvent<{ results?: PaperScreening[]; error?: string }>) => {
        if (worker.current !== current) return;
        if (event.data.results) setResults(event.data.results);
        else setError(true);
        setRunning(false);
        current.terminate();
        worker.current = null;
      };
      current.onerror = (event) => {
        event.preventDefault();
        if (worker.current !== current) return;
        setError(true);
        setRunning(false);
        current.terminate();
        worker.current = null;
      };
      // Cancelling, changing inputs or unmounting retires this worker even while
      // the optional publication index is still loading.
      const latestIndex = await loadPublicationIndex(asOf);
      const publicationIndex = latestIndex && latestIndex.checked <= asOf ? latestIndex : undefined;
      if (worker.current !== current) return;
      setIndexDate(publicationIndex?.checked);
      setCleaned(Boolean(latestIndex?.screening));
      setMissingReport(Boolean(latestIndex?.supplementUnavailable));
      current.postMessage({
        papers,
        candidateIds: candidates.map((p) => p.id),
        signals,
        loaded,
        since,
        asOf,
        publicationIndex,
      });
    } catch {
      worker.current?.terminate();
      worker.current = null;
      setError(true);
      setRunning(false);
    }
  }
  return (
    <section className="information-screening" aria-label={ui("信息筛选", "Information screening")}>
      <Button
        variant="outline"
        aria-expanded={open}
        aria-controls="information-screening-content"
        onClick={() => setOpen(!open)}
      >
        {ui("信息筛选", "Information screening")}
      </Button>
      {open && (
        <div id="information-screening-content">
          <h2>{ui("先比对，再判断信息价值", "Compare the evidence before prioritizing")}</h2>
          <p>
            {ui(
              "对当前筛选结果逐篇检查，以完整论文库作为参照。比较依据来自现有记录与摘要；跨源提及不等于独立验证，未找到早期工作也不代表创新。",
              "Screen the current selection against the complete paper library. Comparisons use stored records and abstracts: cross-source mentions are not independent validation, and no retrieved prior work does not establish novelty.",
            )}
          </p>
          <div className="screening-controls">
            <label>
              {ui("收录观察起点（UTC）", "Collection window start (UTC)")}
              <input type="date" value={since} max={asOf} onChange={(e) => setSince(e.target.value)} />
            </label>
            <label>
              {ui("记录截止日（UTC）", "Record cutoff (UTC)")}
              <input
                type="date"
                value={asOf}
                min={since}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setAsOf(e.target.value)}
              />
            </label>
            <Button onClick={run} disabled={running || !validDates || !candidates.length}>
              {running ? ui("正在比对…", "Comparing…") : ui("开始比对", "Run comparison")}
            </Button>
            {running && (
              <Button
                variant="outline"
                onClick={() => {
                  worker.current?.terminate();
                  worker.current = null;
                  setRunning(false);
                }}
              >
                {ui("取消比对", "Cancel comparison")}
              </Button>
            )}
          </div>
          {!validDates && (
            <p role="alert">
              {ui("请选择有效且不晚于今天的起止日期。", "Choose valid dates in order, no later than today.")}
            </p>
          )}
          <p className="screening-note">
            {ui(
              `候选 ${candidates.length} 篇，参照 ${papers.length} 条。按发表时间比较，不还原旧版本。`,
              `${candidates.length} candidates and ${papers.length} reference records. Dates filter prior work without restoring older versions.`,
            )}
          </p>
          <div className="screening-sources">
            <span>
              {ui("跨源资料：", "Source records: ")}GitHub{" "}
              {loaded.github ? ui("已载入", "loaded") : ui("未载入", "not loaded")} / {ui("资讯", "News")}{" "}
              {loaded.news ? ui("已载入", "loaded") : ui("未载入", "not loaded")}
            </span>
            {(!loaded.github || !loaded.news || sourcesError) && (
              <Button
                variant="outline"
                disabled={sourcesLoading}
                onClick={() => {
                  void loadSources();
                }}
              >
                {sourcesLoading ? ui("正在载入…", "Loading…") : ui("载入跨源资料", "Load source records")}
              </Button>
            )}
          </div>
          {sourcesError && (
            <p role="alert">
              {ui(
                "部分来源载入失败，关联尚未查完。请重试。",
                "Some sources could not load. Retry to finish checking links.",
              )}
            </p>
          )}
          {error && (
            <p role="alert">
              {ui("比对失败，请重试或缩小范围。", "Comparison failed. Retry or select fewer papers.")}
            </p>
          )}
          <p role="status" aria-live="polite">
            {running
              ? ui("正在比对记录与出版状态。", "Checking records and publication status.")
              : results
                ? ui(
                    `已检查 ${results.length} 篇，显示 ${visible.length} 篇。`,
                    `${results.length} checked, ${visible.length} shown.`,
                  )
                : ui("筛选、日期或资料变动后需重新比对。", "Rerun after changing filters, dates or sources.")}
          </p>
          {results && (
            <>
              <p className="screening-note">
                {missingReport &&
                  ui(
                    "未能核验本期深度核查证据，请重试。 ",
                    "In-depth evidence could not be verified. Retry to load it. ",
                  )}
                {cleaned &&
                  ui(
                    "全库筛查已移除确认撤稿及高风险记录。深度核查受材料和队列限制。 ",
                    "Library-wide screening removed retractions and high-risk records. Deeper checks depend on materials and queue progress. ",
                  )}
                {indexDate
                  ? ui(
                      `出版索引日期 ${indexDate}。请核对原文，筛查可能漏检。`,
                      `Publication index dated ${indexDate}. Check the original. Screening can miss problems.`,
                    )
                  : ui(
                      "出版状态索引暂不可用。仅查题名与摘要，可能漏检撤稿等变更。",
                      "Publication index unavailable at this cutoff. Title and abstract checks can miss retractions and updates.",
                    )}
              </p>
              <div className="screening-controls screening-result-filters">
                {dimensions.map((dimension) => (
                  <label key={dimension}>
                    {t(titles[dimension])}
                    <select
                      value={filters[dimension]}
                      onChange={(e) => {
                        setFilters({ ...filters, [dimension]: e.target.value });
                        setLimit(20);
                      }}
                    >
                      <option value="all">{ui("全部", "All")}</option>
                      {dimension === "integrity" &&
                        cleaned &&
                        [
                          ["image", ui("图版线索", "Figure findings")],
                          ["reference", ui("引文线索", "Citation findings")],
                          ["repro", ui("实验复算", "Result checks")],
                        ].map(([id, name]) => (
                          <option key={id} value={id}>
                            {name} (
                            {results.filter((r) => r.integrity.findings.some((f) => f.id === id)).length})
                          </option>
                        ))}
                      {dimension === "integrity" && !cleaned && (
                        <option value="exclude-retracted">
                          {ui("排除已撤稿", "Exclude retracted")} (
                          {results.filter((r) => r.integrity.state !== "retracted").length})
                        </option>
                      )}
                      {Object.entries(labels[dimension])
                        .filter(([k]) => !(cleaned && k === "retracted"))
                        .map(([key, label]) => (
                          <option key={key} value={key}>
                            {t(label)} ({results.filter((result) => result[dimension].state === key).length})
                          </option>
                        ))}
                    </select>
                  </label>
                ))}
                <Button
                  variant="outline"
                  onClick={() => {
                    setFilters(emptyFilters);
                    setLimit(20);
                  }}
                >
                  {ui("重置比对筛选", "Reset screening filters")}
                </Button>
              </div>
              <p className="screening-note">
                {ui(
                  "比对结果按标识排序。筛选不影响库内记录。",
                  "Sorted by ID. Filters leave the library unchanged.",
                )}
              </p>
              {!visible.length && (
                <p>
                  {ui("无匹配，尝试重置筛选或核对截止日。", "No matches. Reset filters or check the cutoff.")}
                </p>
              )}
              {visible.slice(0, limit).map((result) => {
                const paper = byId.get(result.paperId);
                if (!paper) return null;
                return (
                  <article className="screening-result" key={result.paperId}>
                    <button className="screening-paper-title" onClick={() => props.onPaper(paper)}>
                      {paper.title}
                    </button>
                    <div className="screening-statuses">
                      {dimensions.map((dimension) => (
                        <span key={dimension}>
                          {t(titles[dimension])}: {t(labels[dimension][result[dimension].state])}
                        </span>
                      ))}
                    </div>
                    <details>
                      <summary>
                        {ui("查看比对依据与关联文献", "Show comparison evidence and references")}
                      </summary>
                      {dimensions.map((dimension) => (
                        <section className="screening-evidence" key={dimension}>
                          <h3>{t(titles[dimension])}</h3>
                          {result[dimension].findings.map((item, i) => (
                            <div key={item.id + i}>
                              <p>
                                <span className="screening-finding-kind">
                                  {item.status === "observed"
                                    ? ui("记录线索", "Observed cue")
                                    : item.status === "review"
                                      ? ui("待复核", "Review")
                                      : ui("证据边界", "Evidence limit")}
                                </span>
                                {t(item.message)}
                              </p>
                              {item.excerpt && <blockquote>{item.excerpt}</blockquote>}
                              {item.comparison && (
                                <div className="screening-chain">
                                  {item.comparison.map((side, index) => (
                                    <section key={index} aria-label={t(side.label)}>
                                      <h4>
                                        {t(side.label)} ({side.count})
                                      </h4>
                                      {side.excerpts.length ? (
                                        side.excerpts.map((excerpt, i) => (
                                          <blockquote key={i}>{excerpt}</blockquote>
                                        ))
                                      ) : (
                                        <p>{ui("未提取到摘要线索", "No abstract cue extracted")}</p>
                                      )}
                                    </section>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                          {dimension !== "logic" &&
                            result[dimension].references.map((ref) => (
                              <p key={ref.id + ref.basis.en} className="screening-reference">
                                {dimension !== "integrity" && byId.has(ref.id) ? (
                                  <button onClick={() => props.onPaper(byId.get(ref.id)!)}>
                                    {ref.title}
                                  </button>
                                ) : /^https?:\/\//i.test(ref.url) ? (
                                  <a href={ref.url} target="_blank" rel="noopener noreferrer">
                                    {ref.title}
                                  </a>
                                ) : (
                                  <span>{ref.title}</span>
                                )}
                                <span>{t(ref.basis)}</span>
                              </p>
                            ))}
                        </section>
                      ))}
                    </details>
                  </article>
                );
              })}
              {visible.length > limit && (
                <Button variant="outline" onClick={() => setLimit(limit + 20)}>
                  {ui("再显示 20 篇", "Show 20 more")}
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
