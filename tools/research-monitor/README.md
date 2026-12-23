# Imaging Folio

Medical image analysis papers, open-source projects, news and rule-based evidence reviews. Both [public](https://yazhouzhu19.github.io/research-monitor/) and [English](https://yazhouzhu19.github.io/research-monitor/en/) entry points load the same edition.

[Analysis](docs/integrated-analysis.md) uses deterministic rules without a language model. It ranks mainstream directions across three sources, shows problems, techniques and applications, and compares two consecutive 90-day periods. The niche view separates a library-wide shortlist from [reviewed histories](docs/longitudinal-analysis.md) with dated paper, dataset and repository evidence. TF-IDF and BM25 suggestions are leads for review. Team outlook offers a separate AI workflow for a selected public author or user-confirmed name/ORCID watchlist. See [FORESIGHT.md](FORESIGHT.md) for AI models, evidence selection, inference limits and the retained legacy diagnostics.

## Paper integrity checks

The independent data build removes verified retractions, duplicate withdrawals and high-risk records before computing the catalog, archive, rankings and atlas. The [Integrity report](https://yazhouzhu19.github.io/research-monitor/integrity/) shows library-wide screening totals, coverage by check, and searchable evidence. Deeper checks depend on available material and queue progress. The page verifies the latest independent data release, falls back to the bundled verified report with a visible warning, and supports offline HTML and JSON export. **Papers → Integrity checks** shows remaining review items and check coverage. **Open source → How checks work** lists flagged project claims. **Full archive and filters → Information screening** compares the retained records. Legacy releases without the gate retain their original status controls. Personal notes and reading lists are kept. See [screening methods and limits](docs/information-screening.md).

## Research Atlas

The **Research Atlas** link in both Folio navigation bars opens `/research-monitor/atlas/`. Its React entry, globe, map and affiliation index load only on that page. Choose a city on the map or in the explorer, then use **Links** to inspect papers shared with another city. The timeline plays the last twelve calendar months. **All** includes older papers.

The map checks the same deployment as Folio on open, on tab return and every five minutes while visible. It downloads a changed index and the corresponding edition, verifies both SHA-256 digests and checks the generation, date and paper count. The status button checks again on demand. A slow or unavailable first release falls back to the bundled snapshot. A failed check leaves an open edition in place. The independent data build updates the map alongside the catalog, without a web rebuild.

Dates refer to publications. Locations are approximate city centres or institution coordinates. The index uses the Folio byline first. Supplementary author affiliations from OpenAlex or Crossref are identified in the paper view. Inferred city matches carry a separate label. Institution aliases can split or conflate records. **Teams** shows recurring coauthor groups inferred from common bylines, with the supporting papers available for inspection. A group needs at least two authors at one institution on two or more works in the edition. Date and topic filters retain groups with any matching evidence. Links count each shared work once per city pair, including authors with dual affiliations. For readability the globe draws only a selection of links. The city list includes every mapped partner on the matching papers.

During map gestures the globe reuses its spherical coordinates, the flat map reuses projected paths and the background runs at a lower pixel density on large displays. The full-resolution view returns after the gesture. The search index builds in idle batches where supported. A search can finish it immediately.

Run from `tools/research-monitor` after installing dependencies.

```sh
# Develop with the configured data service and the bundled fallback
npm run dev
# Rebuild a standalone HTML preview from those same resources
npm run atlas:preview -- .test-build/Research-Atlas.html
# Refresh the index explicitly from a local verified data publication
npm run atlas:build -- ../../../imaging-folio-data/tools/research-monitor/dist
```

To measure interaction performance with Playwright Chromium after `npm run build:web`, run `node scripts/atlas-perf.mjs dist dist desktop`. The arguments select the web build, a local publication with its deployment manifest and data, and the display profile (`desktop`, `retina` or `mobile`). Run each build separately against the same publication on the same machine. The script warms each gesture and reports frame intervals and JavaScript draw times across 72 animation frames. The mobile profile emulates screen size and pixel density only.

The standalone file opens directly from disk. The original paper links and the return link to the public Folio require internet access. This offline file is fixed at export. Site builds install the matching fallback automatically when the data release includes an Atlas. See [geocoding and coverage](https://github.com/YazhouZhu19/imaging-folio-data/tree/main/tools/research-monitor/scripts/atlas-data), [basemap sources](public/atlas-map/README.md) and [software notices](public/atlas-map/licenses.txt).

## Operation

The [data repository](https://github.com/YazhouZhu19/imaging-folio-data) owns collection, source history, verification, analysis and publication. This repository builds the web client and packages a verified fallback. See [release boundaries and local testing](docs/independent-publication.md) for the current process.

The collector and macro dashboard use deterministic keyword classification and statistics. Collection, browsing and the default local AI option require no AI API key, login service or paid backend. Optional AI analysis runs only after the reader clicks Analyze; it does not change source collection or the archive. The previous daily Codex check is not used. GitHub Actions and source API availability remain subject to their provider limits.

The **检查最新数据 / Check for updates** button checks the latest published snapshot. It shows progress and reports whether a newer snapshot was loaded, no published update was found, or the check failed; existing data and personal notes remain available on failure. It does not start source collection. The page also checks quietly every five minutes while visible. To collect sources immediately, a repository maintainer can run the GitHub workflow described below; publication takes a few minutes, and a successful check does not necessarily add papers.

The source status panel separates request failures from limited coverage and reports the last error-free fetch. Confirmed Europe PMC terminal pages are accepted even when the search count exceeds returned core records; count discrepancies remain recorded. If the medRxiv primary API fails, the collector uses the official alternate API and filters its all-category results locally. Recovered primary errors remain in request logs; unresolved failures name the affected source in the page warning. See [COLLECTOR.md](COLLECTOR.md) for pagination limits and fallback behavior.

## Additional public sources

GitHub projects and public announcements discovered through Google News and independent publisher RSS/Atom feeds each have a dashboard with an integrated searchable library. Readers can compare repositories, inspect linked papers, analyze the current source, or compare papers, GitHub and news in Analysis. PI analysis uses only explicit URL / DOI / arXiv links. News snippets are labelled as unverified discovery material; publisher claims and repository popularity are not independent scientific validation. See [SIGNALS.md](SIGNALS.md) for collection, caching, provenance and AI limitations.

The GitHub overview mirrors the paper dashboard: a global library / added-today strip, 7/30/90-day or custom date controls, headline metrics, latest-activity/initial-publication line charts, maintenance composition and direction/language breakdowns. Date filters default to latest repository activity; initial publication uses the GitHub repository creation timestamp, not first Release or conversion to public. Dropdowns reuse the paper dashboard selection component. Dates and "today" use Beijing time. The earliest collected batch is separately inspectable as an inferred baseline; old repositories found during backfill are additions to this library, not newly released projects. Chart drill-through preserves exact record IDs and the full library remains available from the global total.

The public-updates dashboard uses the same summary strip, controls, cards, line charts, and chart-to-library navigation. It defaults to a 30-day publication window and all collected leads, with directly relevant and review-needed records shown separately. Readers can switch to first collection dates, inspect message-type and publisher composition, and open recent messages. News dates and daily ingestion counts use Beijing time; publication is not collection, and multiple reports can describe the same work. The four scoped cards show message count, distinct publisher names, model-related messages, and tool/platform messages. Collection health remains available below the overview.

## Optional AI features outside the Analysis page

Visitors can choose **Qwen3-0.6B**, **Qwen3-1.7B** (default) or **Qwen3-4B** for free through WebLLM, without registering or entering a key. The first explicit analysis downloads approximately 350 MB, 1 GB or 2.3 GB of model files respectively, plus the runtime; the browser can cache them. A WebGPU-compatible browser and several GB of available GPU memory are recommended on a desktop device. A smaller model reduces the download but may produce weaker analysis. Models are not downloaded in the background; failed downloads or unsupported devices do not trigger an API request.

**Free cloud AI** avoids model downloads and WebGPU requirements. Visitors register for their own free **OpenRouter** account and enter a key held only in page memory. Choose automatic `openrouter/free` routing or a compatible free model from the live official catalog. Catalog retrieval sends no key, paper or question. It filters out paid prices, non-text models, missing JSON response support and insufficient context. Free requests enforce zero model prices; there is no automatic paid fallback. Catalog failure preserves the automatic route. Quotas, provider compatibility and queues still apply; faster inference is not guaranteed. The separate **Paid API** option requires an explicit choice and model ID. Reports name the actual model. See the [Qwen model card](https://huggingface.co/Qwen/Qwen3-1.7B), [OpenRouter catalog](https://openrouter.ai/api/v1/models), [limits](https://openrouter.ai/docs/api-reference/limits) and [personal API key page](https://openrouter.ai/settings/keys); these links were checked on 2026-10-14.

**Library landscape**, **custom research interest** and **PI / team analysis** each have independent publication dates and a 6-, 12- or 24-month forecast horizon. The default evidence window is the latest 90 Beijing calendar days. Direction analysis derives categories from paper text rather than requiring a preset direction or modality; custom questions accept natural Chinese or English without strict keyword filtering. Collection queries and the macro dashboard's existing ten interest labels are unchanged.

Each panel defaults to **Quick preview**, using at most 6 distinct works locally or 12 through the API to reduce repeated model calls. **Expanded analysis** raises this to 24 locally or 80 through the API. Both sample across publication times and sources, then process bounded batches. Quick mode trades evidence coverage for less work; counts distinguish the eligible corpus from the actual sample. Results separate observations, conditional forecasts, alternative explanations and validation steps, and every finding must cite supplied paper IDs. Structure and citation-ID validation do not prove that a model's interpretation is correct. These samples do not establish field-wide prevalence, growth or an unstudied research gap. Results, questions and window settings are retained only in session memory for returning from evidence views, and disappear on refresh. Changing model or depth invalidates the result and cancels in-flight analysis.

## Personal data

Saved papers, notes, and team/PI watchlists are stored only in localStorage under `medical-research-monitor:personal:v1`. Chinese and English pages share this browser data. The app does not upload saved-paper lists, reading notes or personal team lists. Local AI keeps the analysis inputs on the device. If the reader explicitly chooses OpenRouter, the sampled public paper/repository/news text and the question they enter are sent to OpenRouter and its model provider; the API key authenticates that request and is not saved in browser storage. Use **Local data → Export backup** before clearing browser data or moving devices. **Import backup** validates the file and requests confirmation before replacing both lists. Private/incognito sessions and blocked/full storage can prevent persistence. Old-site account data is not automatically transferred.

The PI / Teams page also offers a public author directory grouped by the ten research interests, alongside the original personal watchlist categories (ongoing interest, competitive observation and potential collaboration). Directory entries come from the current paper archive, not a fixed or verified PI roster. Selecting an author opens an AI analysis window and public-paper diagnostics without creating a personal watchlist; **Save to my watchlists** opens the existing form for confirmation. Direction filters apply to candidate counts and the assessment scope. Directory counts are library records, while outlook windows deduplicate works. Names and publication affiliations require identity checks and do not establish a lab's membership or current appointments.

Earlier rule-based assessment revisions and manual outcome reviews remain untouched under the separate local key `medical-research-monitor:assessments:v1`. Those records describe the previous rule-based feature; they are not AI-generated history and new AI runs do not write to them. The existing personal backup format is unchanged. AI results are session-only, with no fabricated retrospective forecasts, background notification or server-side personal tracking.

## Development

Requires Node.js 22.13 or later.

```sh
npm ci
npm run dev
npm run build
npm run measure
npm run preview
```

The default build reads one released edition. Use `MONITOR_WEB_DATA_DIR` to build from a local copy of the independent repository's `published/` directory. The full test suite uses pinned fixtures as described in the release guide.

### Resource budgets (Task P0.1)

Every build ends with `scripts/measure-budget.ts`. It writes `dist/budget-report.json` and prints raw/gzip byte sizes for every JS/CSS resource, startup datasets and aggregate startup costs. A resource without an explicit budget, or any raw/gzip limit exceeded, fails the build. `npm run measure` repeats the check against an existing build. For an intentional budget review, `npx tsx scripts/measure-budget.ts --report-only` writes the same report without failing on budget violations; it does not change any limit. Missing files, invalid manifests and inconsistent declared shard sizes still fail.

Initial code is traced from the actual built Chinese and English HTML through Vite's static import graph, with shared files counted once. `budget.json.initialDynamicEntries` can declare modules rendered immediately by a future lazy default view. Other views, WebLLM and its AI worker are reported separately as optional resources; externally fetched model weights are outside the build. `budget.json.initialData` must stay synchronized with loader changes. Currently startup loads the v3 paper manifest and its referenced shards through a validation Worker (with verified v2/v1 fallback). GitHub/news data are requested only after opening those views or selecting their evidence; their default overviews need just the signals manifest. Previous generations and v1 compatibility files are retained on disk but do not count toward startup transfer.

The measured baseline on **2026-10-21 (Asia/Shanghai)** uses source revision `1a2c0da` and the October 20 22:35 local snapshots (8,326 papers and 50,790 GitHub/news records):

| Measured scope | Raw bytes | Gzip bytes |
|---|---:|---:|
| Initial JavaScript | 571,063 | 176,919 |
| Initial CSS | 263,903 | 43,892 |
| Paper manifest + 16 current shards | 68,812,492 | 11,215,528 |
| Signals | 48,640,306 | 7,847,487 |
| All startup data | 117,452,798 | 19,063,015 |
| Initial JS + CSS + data | 118,287,764 | 19,283,826 |

Gzip uses level 9 independently for each resource, so it differs slightly from Vite's default compression estimate. These are transfer-size estimates, not browser timings; HTML, images, request headers and external requests are excluded. Initial limits allow 2% for code and 5% for growing data, rounded up to 1 KiB; individual paper files keep the existing 4 MiB cap. They guard against regressions rather than asserting the current payload is acceptable. Tighten the reviewed limits after optimization; builds never rewrite them automatically.

In the independent data repository, `tools/research-monitor/data/papers.json` is the persistent snapshot manifest. Its metadata and content-addressed `data/papers/<sha256>.json` shards preserve the complete paper library, with each file limited to 4 MiB. The collector reads legacy single-file snapshots too, and writes the sharded format atomically without dropping history. Do not replace the snapshot with an empty seed. The build produces `dist/data/public-papers-v2.json` with a shared query-URL dictionary, reducing repeated provenance strings without removing any records or fields. If the dictionary exceeds the manifest budget, this endpoint falls back to the supported v1 representation. The original `dist/data/papers.json` and its shards remain available for cached v1 clients. Node and Python build checks verify complete decoded equality against the source archive; the workflow publishes `dist/` into `/research-monitor/` and validates both endpoints. Both locale entry HTML files are built explicitly. Do not commit `node_modules`, private backups, credentials, or `.test-build`.

New archive and public snapshots group records by publication month, then sort IDs within each bucket before splitting at the 4 MiB limit. Manifest descriptors include `bucket` (`YYYY-MM`, or `YYYY-MM.part-N` for a split month). Missing, invalid and future dates use `undated`; future means later than the snapshot's `collectedAt`, so rebuilding the same snapshot never depends on the build clock. Writers also accept an explicit `asOf` for controlled migrations and tests. If no snapshot time is available, records remain in `undated`. After decoding, bucketed snapshots restore publication-date descending / ID order; legacy manifests without buckets retain their wire order.

Public query-URL dictionaries preserve previous indices and append new URLs, preventing an unrelated new query from rewriting older month shards. Records and provenance are preserved field for field. An older month's hash can still change when its record contents change, including a new collection provenance entry; stable bucketing only prevents changes caused by other months' insertions. Writers validate the final manifest before atomically replacing it and retain the preceding generation plus sibling manifest references for clients crossing a deployment.

`data/public-papers-v3.json` adds a lossless compact transport alongside the unchanged v1 and v2 endpoints. Each v3 wire record is `[flags, paper]`; flag `1` restores `originalAbstract` from `abstract` only when that field originally existed and was exactly equal. Absent, null and distinct originals remain distinguishable. Authors use `[name, orcid, affiliations, displayName?]` tuples, with optional presence bits and an extra-fields object preserving absent versus null ORCID and any other collected fields. Provenance uses `[queryUrlIndex, collectedAt, queryTrack, sourceRecordId]`, likewise extending with presence bits and extra fields so missing values are never silently replaced by null. Shared institutions are indexed in the manifest; strings with no net savings or no remaining manifest capacity stay literal. Paper-level affiliations reuse the same dictionary. Both dictionaries append entries without changing published indices; dictionary allocation reserves 256 KiB for metadata growth, and all manifests and shards retain the 4 MiB cap. If growing metadata cannot fit a v3 dictionary, that endpoint can carry the lossless v2 or v1 representation instead. Clients prefer v3, then fall back to v2 and v1 if the preferred endpoint is unavailable or invalid; decoded records are verified against the complete archive in Node and Python.

On the saved 8,326-paper snapshot (`collectedAt: 2026-10-20T14:35:21.416Z`), v3 reduces raw shard bytes from 66,577,673 to 46,603,678 (30.00%). Including each format's manifest, raw bytes fall by 26.62%, while independently gzipped HTTP resources fall by 4.41% (11,140,619 to 10,649,085 bytes, gzip level 9). These are measured transport sizes, not a promise that future datasets achieve the same percentage. All 8,326 complete records compare equal in the Node and Python checks.

The browser fetches the versioned public manifest fresh, reuses the last validated library when the manifest is identical, and otherwise loads at most four immutable shards concurrently, verifying byte lengths, SHA-256 hashes, counts and unique paper IDs before showing a complete snapshot. It retains the existing displayed data if any shard fails. One previous generation of shards is retained for clients spanning a deployment. The dashboard still loads the complete library for its existing searches and aggregate statistics. Statistics reuse a Beijing date formatter and cached abstract analysis; auxiliary views load on demand. The overview uses lightweight horizontal bars for interest-direction counts, a task/modality dot matrix, and linear method dot plots, with exact native controls and paper drill-through. Direction bars share a zero-based linear scale and keep exact values visible; the preliminary direction/method combinations retain their area-scaled bubbles. Overlapping labels never imply mutually exclusive shares. Reduced-motion preferences disable chart entrance animations and bar transitions.

Verified paper shards are also retained in the optional `rm-shards-v1` Cache Storage cache, independently
of personal data. Every cache hit is checked against its declared byte length and SHA-256 before use.
A new page can reuse unchanged shards without downloading them; changed manifests request only missing
hashes. Cache denial, quota exhaustion and private mode fall back to network loading. Successful complete
loads retain the current and preceding cache generations; failed or cancelled loads never publish a
partial library or prune the last successful generation.

Use `npx tsx scripts/snapshot-cli.ts check data/papers.json` to verify a snapshot, `migrate data/papers.json` to convert a legacy file without fetching sources, or `export data/papers.json /tmp/papers.json` to reconstruct a single temporary JSON for inspection. Never commit the exported monolith. The workflow checks all staged files against GitHub's 100 MiB limit before committing.

Tests cover source parsing, DOI/native identifier merging, version history, outages, preservation of stored papers, local CRUD, import/export, quota and malformed-data protection, and compatibility of the actual public snapshot. AI tests cover date bounds, distinct-work sampling, scoped inputs, prompt data projection, output/citation validation, batching, cancellation, API request policy and failure handling using controlled responses; these do not establish live cloud-provider availability or real-model research accuracy. `COLLECTOR.md` documents search bounds and provenance.

## Data interpretation

Open **Paper library → Explore statistics & reading leads → Preliminary analysis** to inspect observed research topics, direction–method combinations, and abstract-based reading leads for the selected publication-date window, interest, and source. Each aggregate opens its supporting paper records. Paper details include original objective, methods, and results excerpts when recognizable, plus quoted validation or open-resource signals. These are deterministic reading aids, not model-generated summaries, full-text reviews, novelty claims, or quality scores. Missing/negative/planned evidence must not be presented as completed validation. See [ANALYSIS.md](ANALYSIS.md) for the rules and denominators. The AI outlook is a separate, explicitly invoked workflow. Its conditional hypotheses are not calibrated probability forecasts. The old rule-based engine remains for paper-trajectory and comparison diagnostics; it is not presented as AI output.

The initial snapshot is a recent-paper sample. Queries have caps, tags are heuristic, and journal/preprint versions may remain distinct. Interest labels can overlap and do not rate quality or clinical validity. Expansion from two to ten interests changes collection coverage, so increased counts may partly reflect that scope change. Source errors preserve old records and are visibly reported; an empty HTTP response is never counted as zero new papers. Author names may be ambiguous. Coauthorship and matches to a user-created watchlist do not establish current team membership, competitive strength, or willingness to collaborate.

## Maintenance

Both locale entry pages include static Open Graph and Twitter `summary_large_image` metadata. The share cover is `public/social-preview-v2.png` (1200 × 630); its editable vector source is `public/social-preview-v2.svg`. Vite copies these public assets into every deployment. The same PNG can be attached directly to a social post if the link preview is unavailable. When changing the artwork, use a new versioned filename and update both HTML entry points.

Use **Actions → Research monitor sync → Run workflow** for an immediate refresh. Partial source outages publish the available result with source errors. When all sources fail, the workflow publishes validated failure metadata while retaining the library and marks the run failed. Pages output is checked against a deployment marker and public data SHA-256 before success is reported.

The existing homepage publishes from `main` at the repository root. This workflow preserves that setting and unrelated homepage files. GitHub may delay schedules or disable scheduled workflows after prolonged repository inactivity; check the Actions page if updates stop.

### On-demand source snapshots

`data/signals-v2/manifest.json` provides exact build-time GitHub/news overview aggregates, with
kind/month columnar record shards verified by byte size and hash. The paper landing page does
not initialize this loader. Source overviews first load only this manifest; opening a library,
changing its scope, drilling through a statistic, or selecting that source for AI evidence
loads the relevant kind. Precomputed dates refer to the snapshot day, explicitly labeled in
the UI. The old web-site `data/research-signals.json` URL remains a dated transition snapshot; current data comes from the independent data site's signals-v2 transport. The source repository's file of the same name is now a source archive manifest and must be read with its referenced shards.

Both public loaders conditionally revalidate manifests. The 5-minute scheduler suspends while
the page is hidden and backs off after failures to 10/20/40/60 minutes. Unchanged ETags avoid
bodies; unchanged 200 responses preserve data objects but still incur their response bytes.

### Worker and local performance checks

The default paper loader runs in a module Worker: v3 → v2 → v1, SHA-256 verification,
full decoding/schema validation, sorting, and a shared search/facet index. Searches return
IDs; the page preserves the existing substring behavior and checks generation/cancellation.
Unsupported or failed Worker startup uses the same validated loader on the main thread.

For local performance evidence, build normally, then run
`node --import tsx scripts/instrument-preview.ts` and open
`http://127.0.0.1:4173/research-monitor/__performance.html` with the preview server running.
The local-only visible panel records long tasks, event durations and main-thread resource
requests without sending telemetry. It does not apply CPU throttling, and event samples
are not field INP. The next build removes the instrumented page; it is never generated by
the production build command. Initial JS budgets include the startup Worker separately.

### Bundle inspection and view loading

Every production build writes `dist/stats.html` and `dist/bundle-report.json` using the bundler’s own rendered-module metadata. Final chunk sizes and gzip transfer budgets are measured separately in `dist/budget-report.json`; rendered module contributions are not additive gzip measurements. React and Radix are separate stable vendor groups. Non-default source dashboards and their AI settings load on demand; the WebLLM runtime still loads only after an explicit analysis action. Recharts was used only by an unreachable legacy view and has been removed. See `docs/bundle-splitting.md` for the measured before/after and ten largest main modules.

### Shareable view state (P2.4)

Views and filters are encoded in the URL fragment, for example `#/papers/library?track=segmentation&days=90&q=thyroid`. Main view changes add a browser history entry; filter changes replace it. Back/forward restores that entry's filters, and language links preserve the same fragment. Unknown values are normalized safely. Drill links store only the label and origin in the URL; exact IDs stay in a document-local cache bound to the snapshot generation. Reloaded/shared drills return to their originating overview rather than inventing an equivalent subset. No personal notes or API credentials are encoded in the URL.

### Research scope and diagnosis labels (2026-10-21)

The default paper analysis scope now emphasizes computational imaging methods. Clinical imaging and all stored records remain selectable; personal saved papers are not hidden by scope. Scope is rule-based and imperfect. The independent diagnosis-task version removes standalone “diagnosis”, “diagnosed with” and differential-diagnosis mentions as sufficient signals; detection/classification actions or diagnostic-accuracy evidence are required. On the frozen 8,326-record archive, the diagnosis tag changes from 4,257 to 1,666 records, while the other nine direction counts are unchanged. These are classification changes, not a fall in research activity. On the provisional 400-paper AI audit, precision improves 48.9%→79.8%, recall 66.3%→64.4%; the precision target of 85% is still unmet. See `eval/p4-classifier-comparison.md`.

### P4.9：新闻事件与原始报道

新闻库默认按事件线索展示代表标题、发布者名称数、报道数与最早发布时间；展开后保留每篇报道的全文元数据、原文入口与显式论文关联，也可关闭“按事件整理”恢复逐篇浏览。总览保留原始报道计数，并在同一范围显示“去重后事件数”。初始总览使用 manifest 预计算值；旧 manifest 无事件字段时不虚构数量。

事件采用 `NEWS_CLUSTER_VERSION=2026-10-21-v1`：标题 NFKC 规范化、小写、仅移除已识别发布者后缀、忽略标点与空格，计算 Unicode 字符 3-gram 集合的 Jaccard 相似度。阈值 ≥0.6 且原始发布时间跨度 ≤7×24 小时。同组每一对标题都必须达标，避免链式相似把不同事件串联；排序固定为发布时间与 ID，输入顺序不影响结果。缺失/非法日期或少于 10 个字母数字字符的短标题独立保留，不用采集时间填补发布时间。

这是用于减少重复阅读的启发式线索，不是已验证的事件同一性；改写幅度较大的标题可能漏合并，类似标题也可能误合并。“来源数”按发布者名称忽略大小写和首尾空格计数，未合并机构别名，多家转载不代表多次独立效果验证。原始记录从不合并、修改或删除；方向图与时间序列继续按报道计数，事件数仅是并列参考。随筛选范围变化，事件在当前范围重新计算。测试覆盖 7 天边界、不同标题写法、链式误并、未知日期、全部原记录保留及旧 manifest 兼容。实测见 `eval/news-clustering-report.md`。


### Shareable browsing context

GitHub and news links restore their overview/library tab, category, relevance, date range,
date basis, search and sort; maturity/event-grouping switches are preserved too. PI directory
links restore public author selection, search, direction and sorting. Private watchlist IDs,
API keys, AI settings and unsubmitted analysis inputs are not serialized. Language changes
preserve the hash. Navigation creates history entries; filter edits replace the current entry.
Exact chart-drill IDs remain document-local and bound to the corresponding source's shard
version. A shared/reloaded drill link returns to its overview instead of silently displaying
a broader library. Updating news does not invalidate unchanged GitHub drill records.
