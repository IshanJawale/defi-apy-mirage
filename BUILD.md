Build prompt: Picking Where to Deposit
You are building a team project for Machine Learning for Business Analytics (Plaksha MS-AI, Monsoon 2026). This file is your complete brief. Read all of it before writing any code. Work phase by phase. At each GATE, stop, report what you built and which checks passed, and wait for the human to say "continue".

The companion plan doc ("Picking Where to Deposit — Build Plan") explains the reasoning in prose. This file and that doc describe the same system. If you find a contradiction between them, stop and ask; do not resolve it silently.

1. The problem in one paragraph
About 15,000 DeFi yield pools on DefiLlama advertise an APY. A crypto treasury can hold only K = 30 of them. On the 1st of each month it picks 30 pools to hold for 30 days, using only information published before that day. A good decision earns a high realised yield over the 30 days without the pool collapsing. The project asks whether a model that uses only what was known on the day can pick a better 30 than the naive rule "take the 30 highest advertised APYs", and shows the evidence.

Key dates (today is Tue 24 Nov 2026, India time):

Wed 25 Nov, night: graded core frozen (Phases 0–7).
Thu 26 / Fri 27 Nov: 12-minute team presentation (order drawn by lot).
Tue 1 Dec, 23:59 IST: final submission (dataset, a Python script that reproduces the principal results, run instructions, data sources).
The graded core comes first. The live extras (Phases 8–12) start only after GATE 7 passes.

2. Rules you must not break
These are hard constraints. Each has a test. If a rule blocks you, stop and report; do not work around it.

No leakage. Features for decision date t use only daily points with date < t. Outcomes use only days t+1 … t+30. From the /pools snapshot keep only static descriptors (an allow-list): pool, chain, project, symbol, stablecoin, exposure, ilRisk, underlyingTokens, poolMeta. Every other field is computed "as of today" (for example tvlUsd, apy, apyMean30d, apyPct*, mu, sigma, predictions, count, outlier, volumes) and is dropped at load, so it can never reach a feature matrix. Anything counted across pools (for example "pools the project has") is counted as of t, never from today's list.
No invented ground truth. Every outcome is computed by code from the published daily history. No LLM output is ever an outcome, a label, a feature in the backtest, or evidence that a pick was good.
LLMs write words, never numbers. Any LLM-written text that contains a number not present in its input data is rejected (see §7.6).
The holdout is used once. Holdout months are Jan 2025 – Oct 2026. The holdout evaluation refuses to run unless config.lock.json exists. It stamps the lock's SHA-256 and the git commit on every output. Never tune anything after seeing holdout results; if the human asks you to, remind them of this rule.
Reproducible from a frozen copy. python run_all.py rebuilds every table and figure from data/frozen/with no network access and no API keys.
Never fabricate results. If a step fails or the data does not support a claim, say so. A negative result reported honestly is a valid outcome.
Secrets stay out of git. API keys live only in .env (git-ignored). Install a pre-commit hook that blocks commits containing strings matching common key patterns (sk-, gsk_, AIza, csk-, sk-or-).
Keep a decision log. For every phase, append to DECISIONS.md: what you built, how, why (the reasoning a grader would ask about), and anything you chose that this file left open.
3. Verify, don't assume
Check these at the start of the phase that needs them, and record what you found in DECISIONS.md:

DefiLlama endpoints. https://yields.llama.fi/pools and https://yields.llama.fi/chart/<pool_id>worked on 23 Nov 2026. DefiLlama's yields page also announced that the yields API moves to new endpoints on 13 Nov 2026. Keep base_url in config. If either endpoint fails, look up the current free endpoints in DefiLlama's API docs, report to the human, and wait.
The free-tier rate limit isn't published firmly. Start at 1.5 requests/second and back off on HTTP 429.
e-means API. Requires faiss-cpu>=1.16. from faiss.contrib.e_means import NumpyEmeans; NumpyEmeans(d, k, nepochs=5, seed=1234, max_points_per_centroid=None, ...); centroids, labels = em.train(x) with x a contiguous float32 array. Assign new points with a faiss.IndexFlatL2 built on the centroids. Confirm the signature with inspect.signature after install.
LLM free-tier limits and model ids change often. Read each provider's limits page before writing router.toml. Published limits as of Nov 2026: Groq openai/gpt-oss-120b 30 req/min, 1,000 req/day, 8,000 tokens/min, 200,000 tokens/day; Cerebras about 1M tokens/day; OpenRouter :free models 20 req/min and 50 req/day (1,000/day after a $10 top-up); Gemini free tier set per model.
Local model tags. Run ollama list and check the Ollama library. Target a 3–4B model at 4-bit: llama3.2:3b, phi4-mini or qwen3:4b. The machine is an 8 GB Apple M2.
4. Environment and layout
Python 3.11+, managed with uv. Dependencies: polars, duckdb, pyarrow, httpx, lightgbm, scikit-learn, faiss-cpu>=1.16, numpy, matplotlib, pyyaml, streamlit, pytest. Rust stable, as a Cargo workspace. Crates: tokio, reqwest, axum, serde, serde_json, toml, governor, rusqlite (bundled), tracing, arrow and parquet (or write NDJSON and let Python compact it if build times hurt on 8 GB).

The machine has 8 GB of RAM. Prefer Polars lazy frames and DuckDB over loading everything into pandas. Process trajectory vectors in chunks.

deposit-picker/
  README.md              run instructions + data sources (graded)
  DECISIONS.md           how and why, per phase
  pyproject.toml
  .env.example           names of the keys, no values
  config/default.yaml    every tunable in one place (§8)
  contracts/             JSON schemas for the four contract files (§5)
  data/
    raw/                 git-ignored: raw JSON from the API
    frozen/              submitted: Parquet + MANIFEST.json (row counts, SHA-256)
    live/                git-ignored: hourly snapshots, ledger
  picker/
    fetch.py  freeze.py  load.py  panel.py  features.py  outcomes.py
    motifs.py  rules.py  model.py  evaluate.py  figures.py
    scorer.py  ledger.py
    llm/ client.py  briefs.py  report.py  grounding.py  tabular.py
  run_all.py             the graded entry point
  tests/                 pytest, run by run_all.py --check
  dashboard/app.py       Streamlit
  reports/               metrics.json, figures/, tables/, report.md
  rust/
    Cargo.toml           workspace
    ingestd/  router/  api/
5. Contracts (write these first)
Phase 0 writes these schemas into contracts/ before any other code. Every workstream builds against them, which lets them run in parallel.

File	Columns (type)	Key
pool_daily.parquet	pool_id (str), date (date, UTC), tvl_usd (f64), apy (f64), apy_base (f64, nullable), apy_reward (f64, nullable)	(pool_id, date)
pool_meta.parquet	pool_id, chain, project, symbol (str), stablecoin (bool), exposure (str), il_risk (str), underlying_tokens (list[str]), first_seen (date, from history)	pool_id
panel.parquet	pool_id, decision_date, every feature column (§7.3), y_yield (f64), y_collapse (bool), y_good (bool), plus apy_capped_days (int)	(pool_id, decision_date)
shortlists.parquet	decision_date, approach (A, R1, R2, B, C), k (10, 30, 50), rank (1…k), pool_id, score (f64)	(decision_date, approach, k, rank)
6. Phases
Each phase lists Build, Check (all must pass) and Explain (the DECISIONS.md entry). Phases 0–7 are the graded core.

Phase 0: Skeleton and contracts
Build: the repository layout, pyproject.toml, the config file, the contract schemas, a load.py that validates a frame against its schema, the pre-commit secret hook, and .gitignore covering .env, data/raw, data/live.
Check: pytest runs; the schema validator rejects a frame with a missing or extra column.
Explain: why the contracts exist (parallel work, no silent schema drift).
GATE 0.

Phase 1: Data pull and freeze (workstream W1)
Build:
fetch.py pools: GET /pools and write the raw JSON plus pool_meta. Drop every snapshot statistic (Rule 1) at load time.
fetch.py charts: GET /chart/<id> for every pool in the list, not only today's large ones. Use async httpx with a token bucket at 1.5 req/s, exponential backoff with jitter on 429/5xx, at most 5 retries, and resume (skip ids already on disk). Log failures to data/raw/failures.csv. Expect about 3 hours.
fetch.py sample --n 200: a random 200-pool sample written in contract format, so other workstreams can start within the hour.
freeze.py: compact the raw files into data/frozen/pool_daily.parquet and pool_meta.parquet. Write MANIFEST.json with the fetch time, the base URL, row counts and SHA-256 hashes.
Check: ids in pool_meta equal ids in pool_daily minus logged failures; no duplicate (pool_id, date); the manifest hashes match the files.
Explain: why every pool is fetched (small pools today are disproportionately the ones that collapsed); why a frozen copy; why the language doesn't matter for this step (the rate limit sets the time).
Also report: how many listed pools have histories ending more than 7 days before the fetch date. That is your evidence on survivorship bias.
GATE 1.

Phase 2: Panel and outcomes (workstream W2)
Build: panel.py, features.py and outcomes.py implementing §7.1–7.4 exactly.
Check (tests in tests/test_leakage.py and tests/test_outcomes.py):
Future-shuffle test: for 50 random (pool, t) pairs, overwrite every point with date >= t with random values, rebuild that pool's features at t, and assert they are bit-identical.
Column allow-list: no column outside the allow-list in config reaches the feature matrix.
Window check: for every row, max(feature date) < t <= min(outcome date).
Hand-built outcome cases: a pool that dies on day 10; a pool with a 2-day gap; a pool with a 5-day gap; a pool whose TVL falls to 40% then recovers; a pool whose last point is the snapshot date. Each gets the y_yield and y_collapse the definitions in §7.4 imply.
Explain: the definitions and the reason for each choice.
GATE 2.

Phase 3: Baselines (W2)
Build: rules.py with A (headline APY), R1 (largest TVL) and R2 (base APY among pools with TVL of at least $10M), each producing shortlists for K in {10, 30, 50} on every decision date, in contract format.
Check: ranks are 1…k with no duplicate pool per (date, approach, k); every chosen pool is eligible at that date.
Explain: why each rule is there (A: the required baseline; R1: "the most established"; R2: the strongest one-line rule, the one the model really has to beat).
Phase 4: Model (W2)
Build: model.py with
a LightGBM regressor on y_yield (Huber loss) and a LightGBM classifier on y_collapse;
score B = ŷ − λ · p̂, with λ in APY percentage points chosen from {0, 5, 10, 20, 40} on validation;
a ridge regression on the same features (standardised, one-hot for chain and exposure, project as target-encoded within training folds only) as the simpler variant;
optional: LightGBM LambdaRank with within-date relevance grades (quintiles of y_yield).
Validation: expanding window. Validation months are each month of 2024. For validation month v, train only on decision dates t with t + 30 days < v (the purge). Tune num_leaves {15, 31}, min_data_in_leaf {50, 200}, learning rate 0.05, trees by early stopping on the fold. Fixed seeds.
C: B's scores, filled greedily with at most 3 pools per project and 10 per chain.
Check: no 2025–2026 decision date appears in any training or validation fold (assert it); results are identical across two runs with the same seed.
Explain: why two models instead of one (the yield-risk trade-off stays visible through λ); why within-date ranks as features (APY levels swing with the market); why C (30 pools in one protocol are one bet).
Phase 5: e-means motifs (workstream W3)
Build: motifs.py.
For every pool-day with 30 prior days, a 60-dimensional float32 vector: 30 days of log(1 + APY/100) and 30 days of the daily change in log TVL, each standardised within the window (zero variance → zeros).
Fit NumpyEmeans(d=60, k=64, nepochs=3, seed=1234) on pool-days from 2022–2024 only. If there are more than 2M vectors, subsample to 2M (memory). Inside validation, refit per fold on data before the fold.
Assign each (pool, t) to its nearest centroid with faiss.IndexFlatL2, in chunks. Features: motif_id(categorical) and motif_dist.
Describe each motif by collapse rate and median y_yield, computed on training rows only.
Ablation: B with and without motif features on the 2024 validation months. Keep the motif features only if mean validation Precision@30 or mean realised yield improves; record the numbers either way.
Reproduce the speed check: e-means (3 epochs) against faiss.Kmeans(niter=25, max_points_per_centroid=10**9) on your real vectors; record time and held-out MSE.
Check: the codebook used for holdout features was fit only on rows dated before 1 Jan 2025.
Explain: what a motif is, why e-means (lower loss in fewer passes on the largest data in the project), and the honest caveat: at this scale the saving is seconds, so the contribution is the feature, judged by the ablation.
Phase 6: Evaluation, lock, holdout (W2)
Build: evaluate.py.
evaluate.py --validation: the metrics of §7.5 on 2024 months for every approach.
evaluate.py --lock: write config.lock.json (feature list, hyperparameters, λ, caps, motif on/off, git commit, timestamp) and its SHA-256. Refuse if the git tree is dirty.
evaluate.py --holdout: refuse without the lock. Retrain on all decision dates up to Dec 2024 (respecting the purge), then score every month Jan 2025 – Oct 2026 for A, R1, R2, B, C at K = 10, 30, 50. Write reports/metrics.json and reports/tables/*.csv, each stamped with the lock hash and commit.
Optional variant, run under the same lock: a rolling refit that retrains B before each holdout month on every decision date whose outcome window has closed. Report it beside the single-fit result; don't swap it in because it looks better.
Check: tests/test_lock.py proves the holdout command fails without a lock and with a lock whose hash doesn't match.
Explain: the purge, the lock, why the month is the unit of uncertainty.
Phase 7: Figures, run_all.py, README (W2)
Build:
figures.py: (1) monthly realised yield by approach over the holdout; (2) collapse share by approach; (3) the B − A gap per month with its bootstrap 95% interval; (4) K sensitivity; (5) A vs B composition (reward share, TVL, stablecoin share, top chains); (6) Jaccard overlap of A and B by month; (7) the pools B dropped from A's list and their outcomes; (8) motif centroid shapes.
run_all.py: runs tests (--check), panel, rules, model, motifs and evaluation from data/frozen/, then figures. No network, no keys. Under 15 minutes on the 8 GB Mac.
README.md: what the project does in five lines, how to install and run, how to refresh the data (fetch.py, freeze.py), every data source with its URL and fetch date, and the known limitations (§9).
Check: in a fresh clone with network access disabled, uv sync && python run_all.py reproduces reports/metrics.json byte-for-byte, apart from timestamps.
Explain: what each figure shows and what it does not show.
GATE 7: the graded core is frozen. Report the headline numbers from metrics.json (copied, never retyped), the validation-vs-holdout comparison, and any check that failed. Do not start Phase 8 until the human confirms.

Phase 8: ingestd in Rust (workstream W4)
Hourly: GET /pools and append to data/live/snapshots/date=YYYY-MM-DD/hour=HH.parquet. Daily at 02:00 UTC: refresh /chart for every pool seen in the last 48 hours. Use the same rate limit, backoff and resume logic as Phase 1. base_url comes from config.
Write data/live/ingestd.health.json (last success and last error per job).
Check: kill the process mid-run and restart it; no duplicate rows, no lost hour.
Explain: hourly snapshots keep pools that later die, so they fix survivorship bias from now on.
Phase 9: LLM router in Rust (W4)
An OpenAI-compatible POST /v1/chat/completions on 127.0.0.1:8787. An extra request field task takes brief, report or critic, plus an optional exclude_provider. Also GET /health and GET /quota.
router.toml lists providers (name, base_url, model, env var for the key, rpm, tpm, rpd, tpd, max_concurrency) and routes per task:
brief: groq → cerebras → openrouter → local
report: gemini → cerebras → local
critic: like brief, skipping whichever provider wrote the text (exclude_provider)
local: Ollama at http://localhost:11434/v1
Per provider: governor buckets for requests/min; a token-per-minute bucket charged with an estimate (characters ÷ 4) before the call and corrected from usage after; daily counters persisted in SQLite so a restart doesn't reset them; budgets refreshed from response headers where sent (Groq's x-ratelimit-*); a circuit breaker that opens on 429/5xx for retry-after seconds, or 30 s doubling to at most 10 min; a semaphore for concurrency.
When the request carries a JSON schema: validate the reply; on failure retry once on the next provider.
A SQLite cache keyed on SHA-256(model + messages + params): a hit returns the stored reply and is marked in the trace.
A trace line per call to data/live/router_trace.jsonl: time, task, provider, model, latency_ms, prompt and completion tokens, cache_hit, fallback_reason.
Response header x-router-provider names who answered.
Check: an integration test with a mock provider returning 429 shows a fallback; one whose cloud providers are all disabled answers from local; a repeated request is a cache hit.
Explain: why Rust (async HTTP and rate-limiting crates, steady memory on 8 GB, a long-running service); why limits live in config (free tiers change).
Phase 10: LLM briefs and report prose (W4, Python, talking to the router)
llm/tabular.py: serialise flat feature rows as CSV (smallest for flat tables) and nested items as TOON. Measure prompt tokens for both against JSON on 20 real rows and record the result.
llm/briefs.py: for each pool in the B and C shortlists at K = 30 (holdout months and live months), send that pool's feature row at t and its motif description. Get back one paragraph, under 90 words: why the model ranked it, its main risk flag, and what would make it drop out. Then run a critic call on a different provider: "Does every claim follow from the data? Answer JSON {ok: bool, problems: [str]}".
llm/report.py: from reports/metrics.json only, draft reports/report.md (results narrative, where B wins and loses, limitations).
llm/grounding.py: extract every number from the LLM text with a regex (integers, decimals, percentages, thousands separators). Each must match a value in the input (allow rounding to 0, 1 or 2 decimals, and ×100 for shares shown as percentages). Also allowed: K values, 30, years and the dates in the input. Anything else fails. On failure: retry once on another provider, then drop the text and log the reason. tests/test_grounding.py plants a wrong number and asserts rejection.
Briefs are never computed for backtest decisions as inputs, and never change a shortlist. They are display text.
Explain: Rule 2 and Rule 3, and the lookahead reason: an LLM trained into 2026 knows which protocols failed in 2024–25, so any LLM judgement about a past date is contaminated.
Phase 11: API and dashboard (W4)
rust/api (axum): read-only GET /metrics, GET /shortlists?date=&approach=&k=, GET /pools/{id}(history + latest features + brief), GET /ledger, and GET /events (server-sent events when a new snapshot or ledger entry lands). Serve the JSON and Parquet the Python side writes; the API never computes a metric.
dashboard/app.py (Streamlit), reading the same files through DuckDB:
Backtest: monthly realised yield and collapse share for A, R1, R2, B, C; the B − A interval; K sensitivity; a λ slider showing how B's shortlist shifts (precomputed for the λ grid).
Shortlists: A, B and C side by side for any month; overlap; composition.
Pool: APY and TVL history with the decision date marked; features at t; motif; the brief, with its grounding and critic status.
Clusters: centroid shapes, collapse rate and yield by motif.
Live: today's shortlists; the ledger, with filled and pending outcomes.
System: ingest freshness; router traces (provider share, p95 latency, fallbacks, quota left).
Every number on screen is read from a file the Python core wrote; label each panel with its source file.
Phase 12: Scorer and paper-trading ledger (W2 + W4)
scorer.py --date YYYY-MM-DD builds features for that date from data/live + data/frozen with the samefeature code, loads the locked model, and writes A, B and C shortlists.
ledger.py appends each month's shortlists to data/live/ledger/YYYY-MM.parquet with a timestamp and a .sha256 file. It refuses to overwrite an existing month. Thirty days later, ledger.py --settle fills outcomes with the same outcome code.
Schedule with launchd (macOS): the scorer at 00:30 UTC on the 1st, settle daily. The first ledger entry is 1 Dec 2026.
Explain: the ledger is the only test nobody can tune after the fact.
7. Exact definitions
7.1 Decision dates and eligibility
Decision dates: the 1st of each month, from the first month in which at least 100 pools are eligible, through 1 Oct 2026.
Train/validation dates: before 1 Jan 2025. Holdout: 1 Jan 2025 – 1 Oct 2026 (22 dates).
Eligible at t: the pool's last point with date < t has tvl_usd >= 1,000,000, and its first point is at least 30 days before t.
7.2 Cleaning
APY values are percentages. Cap daily apy, apy_base and apy_reward at 1,000 before anything else; count capped points per row (apy_capped_days). Run the holdout evaluation both with the cap and without it.
Negative or null tvl_usd → drop the point. Null apy_base or apy_reward → leave null; LightGBM handles it, ridge gets an indicator column.
7.3 Features (all from points with date < t)
apy_now, apy_base_now, apy_reward_now, reward_share (= reward ÷ apy, 0 if apy is 0), apy_mean_7, apy_sd_7, apy_mean_30, apy_sd_30, apy_slope_30 (OLS slope per day), age_days, tvl_now, log_tvl, tvl_chg_7, tvl_chg_30(log ratios), stablecoin, exposure, chain, project, project_pools_live_at_t, rank_apy, rank_apy_base, rank_tvl (within-date percentiles), motif_id, motif_dist.

7.4 Outcomes (days t+1 … t+30)
Series end: a pool's history has ended at day e if e is its last point and e < snapshot_date − 7 days.
y_yield = (1/30) × Σ over d = t+1 … t+30 of the daily APY, where gaps of up to 3 days inside a live series carry the last value forward, days after the series end count as 0, and longer internal gaps count as 0 (flag them).
y_collapse = True if min(tvl over the window) < 0.5 × tvl at t (the last point before t), or the series ends inside the window. Also store the end-of-window variant (tvl at t+30 < 0.5 × tvl at t) for a sensitivity check.
y_good = (y_yield ≥ the median y_yield across eligible pools at t) and not y_collapse.
If the window extends past snapshot_date − 1, the row has no outcome and is excluded.
7.5 Metrics
Per decision date and shortlist: mean y_yield (equal weights), Precision@K = (good picks) ÷ K, collapse share, and the B − A difference in mean y_yield. Across holdout months: mean, standard deviation, months where B > A, and a percentile 95% interval for the mean monthly B − A difference from 10,000 bootstrap resamples of months (seeded). Secondary: a Wilcoxon signed-rank test on the monthly differences. Shortlist comparison: Jaccard(A, B) per month; composition of each list; the pools in A but not in B, with their outcomes. Report 2025 and 2026 separately as well as together.

7.6 Number grounding
See Phase 10. A text passes only if every number in it is in the allowed set built from its own input. Never relax this to make a text pass.

8. config/default.yaml defaults
base_url: https://yields.llama.fi
fetch: {rps: 1.5, max_retries: 5}
decision: {k: [10, 30, 50], main_k: 30, horizon_days: 30, min_tvl: 1_000_000, min_history_days: 30}
split: {holdout_start: 2025-01-01, holdout_end: 2026-10-01, validation_year: 2024}
cleaning: {apy_cap: 1000, ffill_max_gap_days: 3, end_grace_days: 7}
outcomes: {collapse_drawdown: 0.5}
rules: {r2_min_tvl: 10_000_000}
model: {lambda_grid: [0, 5, 10, 20, 40], num_leaves: [15, 31], min_data_in_leaf: [50, 200], learning_rate: 0.05, seed: 7}
diversify: {max_per_project: 3, max_per_chain: 10}
motifs: {k: 64, nepochs: 3, window_days: 30, max_fit_rows: 2_000_000, seed: 1234}
bootstrap: {n: 10000, seed: 11}
feature_allow_list: [ ... the names in §7.3 ... ]
9. Limitations to state in the README and the talk
Survivorship (the /pools list holds pools alive today: report the count from Phase 1); APY is not total return (price risk and impermanent loss on non-stable pools aren't modelled); capacity (rerun with TVL ≥ $10M); equal weights; aggregator data can be revised; K is assumed.

10. Working in parallel
After GATE 0, the four workstreams can run as separate agent sessions:

Workstream	Phases	Starts from
W1 Data	1	nothing
W2 Research core	2, 3, 4, 6, 7, 12	the 200-pool sample, then the full freeze
W3 Clustering	5	the 200-pool sample, then the full freeze
W4 Platform	8, 9, 10, 11	the contracts (Phases 8–9 need no research output)
Each session touches only its own folders and the contract files it consumes. Changing a contract needs the human's approval.

11. How to report at each gate
Report in this order: what was built; the checks run and their results (copied from the test output); anything that surprised you in the data; open questions for the human; the DECISIONS.md entry you added. Keep it short. Copy every number from a file the code wrote; never type a number from memory.