# Decisions: what, how, why

## Verified before building (24 Nov 2026)
- `yields.llama.fi/pools` and `/chart/<id>` both answer, despite DefiLlama's notice that the yields API moves to new endpoints on 13 Nov 2026. The base URL is in config.
- `/pools` was estimated at roughly 6,000 pools from its size. Counted on the 24 Nov 2026 fetch: 14,920 pools, in line with the brief's ~15,000.
- `/chart` fields: `timestamp, tvlUsd, apy, apyBase, apyReward, il7d, apyBase7d, pricePerShare`. Lido stETH's history starts 3 May 2022.
- Timestamps are ISO UTC. Points are at 00:00 before Sep 2022 and around 23:00 afterwards, and some days have two points. We keep the last point per UTC date.
- faiss-cpu 1.16.0 (the version with e-means) has a macOS arm64 wheel only for macOS 15+. `NumpyEmeans` imports without PyTorch.

## Timing
A decision date t is 00:00 UTC on the 1st. Features use dates < t, since a point dated t−1 was stamped about 23:00 on t−1. The 30 holding days are the points dated t … t+29. **Why:** this makes max(feature date) < t <= min(outcome date) testable, and the tests check it.

## Eligibility
A pool is eligible if its last TVL before t is at least $1M, that point is at most 7 days old, and its first point is at least 30 days before t. **Why:** this is the PDF's definition, applied to history at t rather than today's list. Without the staleness rule, a pool that had silently died could count as an opportunity.

## Outcomes
- **y_yield.** Mean daily APY over the 30 days. Gaps of 3 days or less carry the last value forward, days after a pool's history ends count as 0, and longer gaps count as 0 and are logged. **Why:** a dead pool must not be credited with its pre-death average.
- **y_collapse.** TVL below 50% of its level at t at any point in the window, or the history ends before t+30 and the pool's last point is more than 7 days before the snapshot. The end-of-window variant is kept for sensitivity.
- **y_good.** Yield at or above that date's median among eligible pools, and no collapse.

## Model selection
Selection uses 2024 only, in quarterly folds. Each fold trains on dates whose window closed before the quarter starts (the purge).
- Regressor parameters are picked by within-date Spearman correlation.
- Classifier parameters are picked by log loss.
- λ is picked by validation Precision@30. **Why:** Precision@30 rewards high yield and no collapse together, which is the decision's goal.
- Motif features stay only if they win the same comparison (the ablation).

## Motifs
Two codebooks are fitted: one on windows ending before 2024 (used for validation) and one on windows ending before 2025 (used for the holdout). Cluster ids from different codebooks are never mixed.

## Lock
The lock is `locks/frozen.lock.json` plus its SHA-256. It holds the config, the selection, the data hashes and the git commit. The holdout refuses to run if any of these changed. **Why:** this is pre-registration. The holdout is scored once with choices fixed in advance.

## Reproducibility
Every row order is fixed, category codes are ordered deterministically, and LightGBM runs single-threaded in deterministic mode. Two full runs give identical metrics.

## Contracts and environment (24 Nov 2026)
- **Built:** `contracts/{pool_daily,pool_meta,panel,shortlists}.json` (exact column set, type, nullability, key) and `picker/load.py`, which rejects a missing or extra column, a wrong type, a null in a non-nullable column, or a duplicate key. `freeze.py` validates both frozen files before writing them; `panel.py` validates the panel. `tests/test_contracts.py` checks the files and plants each kind of drift. Added `.env.example` (key names only).
- **Why:** the contracts let workstreams build in parallel against fixed layouts, and a schema change has to be a visible edit to a contract file instead of silent drift.
- **Left open by the brief, chosen here:** the panel contract lists every column the panel actually carries, including the outcome diagnostics (`tvl_min_window`, `long_gap_days`, `died_in_window`, ...). Motif features live in `motifs.parquet` under the same key, because there are two codebooks (`_val`, `_ho`) and their cluster ids must not be mixed.
- **Verified:** on Windows 11 with Python 3.12, every pinned dependency installs from wheels, including faiss-cpu 1.16.0. `inspect.signature(NumpyEmeans)` = `(d, k, nepochs=5, batch_size=None, alpha0=None, batch_law='auto', seed=1234, verbose=False, assignment_chunk_size=None, capture_assignments=True, spherical=False, *, unused_threshold=None, max_points_per_centroid=None)`, `train(self, x, init_centroids=None)`, matching the code.
- **Fetch rate:** configured 1.5 req/s; observed about 0.8 charts/s. `/chart` responses carry no rate-limit headers (Cloudflare cache hits). The fetcher does not log retries, so the cause of the shortfall is not confirmed.

## Phase 1: real data pull and freeze (24 Nov 2026)
- `/pools` listed 14,920 pools; every chart was fetched (94 failures on the first pass, all "gave up after 5 retries" or a connection error, all succeeded on the retry pass). The first run was interrupted at 2,460 charts and resumed; nothing was refetched.
- From `data/frozen/MANIFEST.json`: 14,916 pools with usable history, 7,483,317 daily rows, 2022-02-11 to 2026-11-24, snapshot date 2026-11-24.
- **Survivorship evidence:** only 37 listed pools have a history that ended more than 7 days before the snapshot. `/pools` lists pools alive today, so pools that died before the snapshot are almost entirely missing. The collapse rates measured here are therefore lower bounds, and a risk-loving rule like A looks better in the backtest than it would have in reality.
- Panel: 67,944 eligible (pool, date) rows over 55 decision dates (the first is 2022-04-01, 252 eligible pools).

## Phase 5: motif speed check (24 Nov 2026)
From `data/work/frozen/motif_benchmark.json`, on the 401,640 real windows used for the holdout codebook: Lloyd k-means (faiss, 25 iterations) 1.31 s, MSE 41.043; e-means (3 epochs) 0.64 s, MSE 41.113. (Correction, 26 Nov 2026: this was first labelled held-out MSE, but `benchmark()` draws its 50,000 test windows from the same windows both methods are fitted on, so it is a training error on a sample. The comparison of the two fits stands; it says nothing about generalisation. `picker/motifs.py` was left unchanged because the lock pins its hash.) As the brief expected, at this scale the saving is about a second and e-means is not better on loss; the motif's contribution has to come from the feature, judged by the ablation. The ablation dropped the motifs (see `reports/selection.json`).

## Reproducibility across machines (24 Nov 2026)
`run_all.py --check` was rerun on the Plaksha HPC (Linux, Python 3.13.5, node cn02, Slurm job 16769) with the same frozen files (SHA-256 identical) and the same package versions, pinned from the local environment.
- **Same machine:** two local runs give byte-identical panel, motifs and `selection.json`.
- **Across machines:** not byte-identical. The panel differs in the last floating-point digits (largest absolute difference 1.07e-14, in `apy_slope_30`). The holdout motif codebook differs more (1,253 of 67,944 rows get a different motif id): e-means amplifies small numeric differences. Validation metrics moved by up to 0.5% in mean yield and one pick in 360 in Precision@30, even for the model without motifs.
- **What did not change:** the chosen feature set (without motifs), λ = 40, the LightGBM hyperparameters for both models, and the linear model's λ.
- **Why it matters:** differences of one pick in 360 are the noise floor of the validation comparison. Choices separated by a few picks should not be read as strong preferences: with against without motifs differed by 4 picks in 360 locally and by 2 on the HPC. The lock fixes the choice, so the holdout is scored on one machine with one set of choices; a grader on another machine should expect the same decisions and headline numbers that agree to within about this tolerance.

## Phase 4: choosing λ, and the grid (24 Nov 2026)
- **What happened:** with the brief's grid {0, 5, 10, 20, 40}, validation Precision@30 picked λ = 40, the top of the grid. The grid was widened to 80, 160, then up to 1,280 to look for an interior optimum. There is none: Precision@30 keeps rising with λ while realised yield falls. Without motifs, λ = 40 gives 318/360 good picks at 141.17% mean realised APY, and λ = 1,280 gives 329/360 at 89.68% (from the wide-grid `selection.json`, kept outside the repo). With the wider grid the motif ablation also flipped, on a margin of 2 picks in 360.
- **Why Precision@30 does this:** a pick is "good" if it pays at least the month's median yield and does not collapse. The median is low, so a pool paying 10% counts the same as one paying 140%, and a large λ trades away yield the metric does not see.
- **Decision:** keep the brief's grid {0, 5, 10, 20, 40}; do not chase the boundary with a criterion that would end in a low-yield, safety-only list. Chosen: **without motifs, λ = 40**.
- **Check with a second criterion:** the project's main claim is "higher realised yield than A with no higher collapse rate". Picking λ by the highest validation yield whose collapse share is no worse than A's (A on validation: 136.52%, collapse 0.125) gives the same answer: without motifs, λ = 40 (141.17%, collapse 0.1139); λ = 0 to 20 all have collapse 0.1306 or more. So on the brief's grid the choice does not depend on which of the two criteria is used.
- **Linear variant (B_lin):** λ = 0 on the brief's grid.

## Phase 6: sensitivity runs, lock contents, extra guards (24 Nov 2026)
- **Sensitivity variants** (`config: sensitivity`), scored under the same lock with the locked choices, each in its own work and reports folder and never swapped in for the main result:
  - `no_apy_cap`: the whole panel and outcomes rebuilt without the 1,000% cap (brief §7.2);
  - `min_tvl_10m`: only pools with TVL ≥ $10M are eligible (brief §9, capacity).
  The model is retrained on each variant's panel with the locked hyperparameters and λ.
- **The lock records code hashes.** The folder is not yet a git repository, so the lock cannot record a commit. It records the SHA-256 of every file that can change a result (`picker/*.py` except `figures.py`, `run_all.py`, the config and the contracts), with line endings normalised. The holdout lists any of these that changed after the lock in `metrics.json` (`code_changed_since_lock`); it does not refuse, so a later fix is visible rather than hidden.
- **New guards** (`tests/test_guards.py`): every training and validation fold is checked in code (`model.check_fold`) and by a test that records every fold model selection actually trains; the holdout motif codebook's training windows are proven unchanged when all data on or after 1 Jan 2025 is scrambled; `model.check_allowed` refuses any model input outside the allow-list. `check_fold` and `check_allowed` are each tested against a planted violation, and the codebook test also checks that changing data just before the cutoff does change the training windows, so it can fail.
- **Motif profiles** (`motif_profile_<tag>.csv`): collapse rate and median realised yield per motif, on training rows only (decision dates whose outcome window closed before that codebook's cutoff).
- **Holdout extras for the dashboard:** per-pool predictions, B's list under every λ in the grid (an illustration of the dial; only the locked λ is a result), and the pools B added to A's list as well as those it dropped.

## Phase 7: figures (24 Nov 2026)
Added fig7 (the pools B dropped from A's top 30 against the pools it added, by mean and median realised APY and collapse share) and fig9 (the B − A and B − R2 gaps with 95% intervals, main run beside each sensitivity variant). The motif figure is now fig8, matching the brief's numbering.
- What fig7 does **not** show: whether the swaps were good *for the reason the model gave*; only that, on average, the outcome of what came in beat or lost to what went out.

## Phase 11 (brought forward): dashboard (24 Nov 2026)
- **First version** was Streamlit; it was replaced the same day at the team's request (the look was not good enough for the talk). The pipeline-side additions made for it (motif profiles, λ summary, predictions table) stayed.
- **Built:** `dashboard/`, a React + TypeScript app (Vite) with hand-built D3/SVG charts and two three.js scenes (react-three-fiber): Overview, Strategies, Months (with the 3D opportunity cloud), Pool, Model selection, Motifs (3D landscape), Data. `dashboard/scripts/export_data.py` copies numbers from the pipeline's files into JSON (`npm run data`); the app computes no metric and names the source file under every panel. Display arithmetic only: differences between two shown numbers (e.g. "vs A", paid − advertised).
- **Holdout guard in the export:** until `reports/metrics.json` exists for a source, nothing dated on or after `split.holdout_start` is exported (no 2025–26 outcomes, no 2025–26 daily history). Looking at the dashboard before the lock therefore cannot leak the test set into choices.
- **The 3D cloud** places each eligible pool only by what was known before t (x = headline APY, y = TVL, z = reward share, all log or share scales). A's picks sit at the far right of x by construction; "reveal outcomes" recolours by what happened next (paid at least the month's median without collapse / collapsed / neither), size by realised APY. It shows *where* B departs from A, which a table cannot.
- **Why now:** the talk needs a way to walk through the shortlists and single pools; it adds no number of its own. The Live and System pages of the brief depend on the ingestor, router and ledger (Phases 8, 9, 12), which are not built, so they are left out rather than faked.
- **Design:** each approach has one fixed colour on every page (reference palette slots 1–6, checked with the dataviz validator in light and dark: all hard checks pass; three light-mode colours are below 3:1 contrast, so every chart has a legend and a table view). Monthly results are drawn as straight segments between months, not smoothed. The verdict boxes on the Overview apply a fixed rule to the bootstrap interval (above zero, below zero, or includes zero); they are not written by a model.
- **Checked:** `tsc --noEmit` and `vite build` clean; every page screenshotted in headless Chrome for both data sources and both themes with no page error, and inspected. This caught and fixed: overflowing tables, a line-draw animation that could leave lines half drawn (animations removed from lines), a log axis with stacked labels, colliding 3D labels, and drei `<Html>` labels throwing `removeChild` errors on unmount under React 19 (replaced by DOM labels projected from the scene each frame). In headless software WebGL the Motifs scene takes a few seconds to appear; with a GPU it is immediate.

## Dashboard redesign: "promised vs paid" (24 Nov 2026)
- **Why:** the first React version used the generic dark SaaS look (near-black page, one bright accent, identical rounded cards with shadows, middle-dot meta strings). It was redesigned around the project's thesis instead.
- **The hero is the finding:** a full-width deep-water band whose headline quotes the data ("The top 30 advertised 205%. They paid 137%." on the 2024 validation months), beside "the drop", a slope chart from each list's mean advertised APY on the decision date to what it paid over the next 30 days, for A, R2 and B. It is the one animated element (the right ends fall from the promise to the payout; skipped under reduced motion). On the real data before the lock it uses 2024 validation numbers and says so; after the holdout is scored it uses the holdout.
- **Pipeline addition it needs (made before the lock, descriptive only):** `metrics.per_month` and `metrics.summary` now also report `mean_headline`, the mean advertised APY of each list at t, and the validation λ table carries it too. Nothing chooses on it. Real validation reran with the same result (without motifs, λ = 40); on 2024, A's lists advertised 204.9% and paid 136.5%, R2's advertised 40.9% and paid 39.5% (`reports/selection.json`).
- **Visual system:** fog page, white paper panels for tables, slate-navy ink, deep water for the hero and the 3D instruments; Bricolage Grotesque (slightly condensed) for headlines and figures, IBM Plex Sans with tabular figures for everything else; a slim top bar instead of a sidebar; stat rows as one ruled strip rather than boxed cards; charts on the page under a hairline, tables in panels. Data colours stay on the validated palette (dark-surface steps inside the deep panels). A navy night theme is the dark option.
- **Checked:** type-check and build clean; every page screenshotted in both data sources and both themes with no page error. The critique passes fixed a headline that wrapped mid-phrase, colliding labels on the drop chart, lowercased names that broke "APY"/"TVL", unreadable 3D axis titles inside the deep panels, and stale colour variables that rendered black.

## Dashboard redesign 2 and the Method page (24 Nov 2026)
- **Why:** the team judged the previous look generic. The new one follows Superdesign's published style recipes (superdesign.dev/styles): Dark Mode UI (designed dark surfaces, elevation by lightness, no pure black or white), Glassmorphism for dashboards (glass only on the navigation and hero headline; tables and charts on near-opaque panels), Bento Grid (4 columns, 16px gap, 24px radius, one 2x2 anchor cell, unequal cells) and Aurora (a three-hue backdrop behind the hero only, 18s drift, off under reduced motion). typeui.sh could not be read (it refused automated access). Typefaces: Sora and Manrope. The light theme was dropped: the Aurora recipe rules out light backgrounds.
- **Method page:** the pipeline as eight steps; a real pool-month turned into its 60-number vector by the pipeline's own functions (`picker.motifs._calendar`, `_vectors`, called from the exporter) and shown against the centroid it was assigned to; the two codebooks on a timeline with their window counts; e-means against Lloyd's k-means from `motif_benchmark.json`; the 2024 motif ablation from `selection.json`; and the leakage guards. The example window is the first of B's picks in the last month whose APY moves and never touches the 1,000% cap, so the shape is visible.
- **Fixed on the way:** `npm run data` now also refreshes the data inside a built `dist/`, and the app fetches its data without caching. A stale built copy had kept showing the sealed holdout after the lock and holdout had run.

## Dashboard redesign 3: a finance product, not a template (25 Nov 2026)
- **Why:** the team judged the aurora/glass/bento version generic. Its parts were all template defaults (gradient backdrop, glass panels, identical rounded cards, a gradient button, explanatory text and a source footer in every box), none of them specific to this project.
- **What replaced it:** white paper and black ink; colour only for the two protagonists, B blue and A orange (validated pair on white: CVD ΔE 24.7, contrast passes), every other approach grey and identified by direct labels; one typeface, Archivo, with its width axis as the expressive device (wide figures, condensed headlines); no cards, shadows or gradients. Sections are separated by space, rows by rules. The signature interaction is a brokerage-style chart: the giant figure above it follows the month under the cursor.
- **Pages cut from eight to five:** Model selection and Motifs folded into Method; pool pages are reached from Months.
- **Pool charts cap daily APY at the pipeline's 1,000%** by default, with the raw peak stated and a control to show raw values; some pools report spikes near 1,000,000%, which made the uncapped chart unreadable.
- **Checked:** type-check and build clean; every page screenshotted on real data with no page error. The review passes fixed missing month bars (a grid column of zero width), table headers covering the first row inside scrolling lists, unrounded line-end labels, and repeated verdict text.
- **Follow-up (25 Nov 2026):** dark mode added back as the same design inverted (near-white ink on #121212; B and A in the palette's dark-surface steps, which pass every validator check on that page: CVD ΔE 26.8), toggled in the top bar, following the system setting until chosen. The 1,120px centred column was replaced by a full-width layout with 48px margins (capped at 1,760px for very wide screens); paragraphs keep a reading measure.

## Dashboard redesign 4: cream and teal, four sections (25 Nov 2026)
- **Why:** the team asked for a complete redesign (PROMPT.md) with the colour language of a painted reference (deep teal, dusty pink, coral, mustard, sage on cream).
- **What changed:** five pages became four sections (Verdict, Explorer, Robustness, Method); pool detail is a URL-addressable drawer (`/pool/:id`) over the page you came from; old links redirect. B is dusty pink and A deep teal on every page; coral marks collapse, sage gains, mustard the current selection. The series colours were run through the dataviz validator in both themes (CVD separation and normal-vision floor pass; teal A and grey R1 sit outside the generic chroma band by design). Dark mode is the same design on deep teal.
- **Charts:** one shared chart core (axes, tooltips, number formats, keyboard scrubbing) replaces per-chart code. The Verdict's main figure puts realised APY and the B − A gap on one month axis with one crosshair. The forest plot gives each gap its own scale (the uncapped run is orders of magnitude wider).
- **3D:** the cloud and the motif landscape share one stage with real axes, back walls chosen by the camera's octant, drop lines, view presets, zoom, reset, auto-rotate (off by default) and full screen; rendering is on demand and paused off screen. The cloud's coordinate maths is unchanged (now in `three/cloudScale.ts`, unit-tested).
- **Display only:** the Verdict now also shows `metrics.composition` and `dropped_from_A` / `added_by_B`, which the pipeline already wrote. The app still computes no metric.
- **Accessibility (UX4G, uxdt.nic.in):** 16px body, 1.5 line height, rem type scale, 4.5:1 text contrast (the palette grey was darkened to #686b65 for text), 48px touch targets on coarse pointers, skip link, text-size switch.
- **Checked:** `tsc --noEmit`, `vite build`, 54 Vitest unit tests (Vitest 5; `npm audit` clean), every page in headless Chrome at 1440/1280/1100/1024/768/390 px in both themes and both sources, the sealed state from a scratch copy of the export, 24 scripted interaction checks, no page errors.

## Explainer PDF (25 Nov 2026)
- `docs/Picking-Where-to-Deposit-Explained.pdf`: the project from first principles to the findings, for a reader new to finance, DeFi and ML. Built from `docs/explainer/` (HTML chapters + `build.py`, printed by Chrome).
- **Numbers are never retyped:** every result is a `{{placeholder}}` filled from `reports/` and `data/` at build time; an undefined placeholder stops the build. The bootstrap figure recomputes the B − A interval with the pipeline's seed and method and matches `metrics.json` exactly ([+2.891, +8.509]).
- **Descriptive figures computed for the document** (regression to the mean by APY percentile; how much of the advertised rate was kept by reward share) summarise `panel.parquet`, are labelled as such, and choose nothing. The second one does not support the simple "rewards fade" story within the top APY decile, and the document says so.

## Dashboard redesign 5: terminal language (25 Nov 2026)
- **Why:** the team preferred the design language of typesafe.ai (studied page by page, including its hover behaviour) to the cream-and-teal look of redesign 4.
- **What changed (styling and layout only):** paper (#FBFBFA) and graphite (#1E1E1E) grounds; pink #F386A1 marks model B and whatever the reader is touching (window title bars, sage plates, chips and clickable rows turn pink on hover or focus); sage #ABBAB9 dot-grid plates for headline figures; every section is a window whose black title bar names the part and the pipeline file its numbers came from. Type is Host Grotesk (display, set large and tight in Title Case), Fragment Mono (labels, chart ticks) and VT323 (window title bars only), replacing Geist. Series: B pink, A ink, R2 signal blue, C pale pink dashed, R1 grey, B lin deep rose dotted.
- **Verdict** opens with the result as display type ("B Paid 177.6% / A Paid 172.0%"); the Explorer opens with the month as display type.
- **3D:** both stages are a graphite dot-grid display in both themes (transparent canvas over CSS), with stage-scoped colour tokens (`--pt-*`, `--stage-*`) that WebGL resolves as before; tooltips and axis titles are small chrome windows. Unpicked pools were brightened (#8f8f8a) after review so the cloud's shape reads.
- **Unchanged:** routes, data loading, selectors, chart maths and every number.
- **Checked:** `tsc --noEmit`, `vite build`, 54 Vitest tests; every page screenshotted at 1440 px in light and dark and at 375 px (no horizontal scroll). Review fixes: CSS `capitalize` turned λ into Λ (now opted out), the Explorer rail table overflowed, and the 3D view chips ran off-screen on phones.
