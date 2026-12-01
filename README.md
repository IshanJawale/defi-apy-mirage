# Picking Where to Deposit

**Dataset:** [`data/frozen/`](https://github.com/IshanJawale/defi-apy-mirage/tree/main/data/frozen) (two Parquet files and their manifest; [what is in them](#the-dataset)). Source: DefiLlama yields API, [`yields.llama.fi/pools`](https://yields.llama.fi/pools) and `https://yields.llama.fi/chart/<pool_id>`.

Ranking DeFi yield pools for a treasury that can fund only K = 30 of them. Team project, *Machine Learning for Business Analytics*, Plaksha MS-AI, Monsoon 2026.

On the 1st of each month the treasury picks 30 pools to hold for 30 days, using only what was published before that day. We compare the naive rule (top 30 by headline APY) with a model that predicts realised yield and collapse risk, on 22 held-out months (Jan 2025 – Oct 2026), judged only by what the pools actually paid.

## Run it

The repository already contains everything needed to reproduce the results without a network connection or API keys:
the frozen dataset (`data/frozen/`), the lock (`locks/frozen.lock.json`) and the scored results (`reports/`).

### 1. Set up once (Python 3.11 or newer)

```bash
# macOS / Linux
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

```powershell
# Windows (PowerShell)
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
```

With uv instead: `uv venv`, activate it as above, then `uv pip install -e ".[dev]"`.
On macOS, if `import lightgbm` fails with a libomp error, run `brew install libomp`. On macOS older than 15, faiss-cpu
1.16 has no wheel; the motif step then falls back to k-means and records which algorithm ran.

### 2. Reproduce the results (about 2 minutes, no network)

```bash
python reproduce.py
```

This is the one script to run. It calls `run_all.py --check` (the 25 tests; then the panel, the motifs and the 2024
validation from `data/frozen/`, the lock check, the holdout with the locked choices, the two sensitivity variants and
the figures), times e-means against Lloyd's k-means, and then **prints the principal results of the presentation**,
labelled with the slide numbers of `presentation/deck.pdf`. It also writes the two shortlists with pool names to
`reports/tables/shortlists_A_vs_B.csv` (top 30 of A and B, every holdout month) and the data behind slide 4 to
`reports/tables/rtm_by_apy_percentile.csv`. `python reproduce.py --report-only` prints the results of an earlier run
again without recomputing.

The results are identical to the committed ones apart from the run timestamps (checked from a fresh clone on the
machine that produced them; see *About the lock and reproducibility* for other machines). The e-means timings in
seconds depend on the machine. On Windows, git may list the regenerated CSV tables as modified; that is line endings only.

Tests alone: `python -m pytest`.

### 3. Open the dashboard (Node.js 20.19+ or 22.12+)

```bash
cd dashboard
npm install          # once
npm run data         # copy the results into the dashboard; rerun after every pipeline run
npm run dev          # opens on http://localhost:5173
```

For a static build instead: `npm run build`, then `npm run preview` (http://localhost:4173), or open `dashboard/dist/`
from any web server. `npm run data` uses the project's `.venv` automatically.

### Optional: a quick check on synthetic data (about 30 seconds)

```bash
python run_all.py --synthetic --check --auto-lock
```

Generates data in the API's exact format and runs the whole pipeline on it. Its outputs go to `reports/synthetic/` and
are a plumbing check, not results. The dashboard can show them with the "Synthetic" switch.

### Starting over with fresh data (not needed to reproduce)

```bash
python -m picker.fetch pools
python -m picker.fetch charts     # about 5 hours for ~15,000 pools; resumable; failures go to data/raw/failures.csv
python -m picker.freeze           # writes data/frozen/*.parquet and MANIFEST.json
```

New data no longer matches the lock, so the holdout will refuse to run. Scoring new data means deliberately removing
`locks/frozen.lock.*`, running `python run_all.py --check` (it stops before the holdout), reviewing
`reports/selection.json`, running `python -m picker.evaluate lock`, and then `python run_all.py`. That is a new,
separately reported holdout; note it in DECISIONS.md.

### About the lock and reproducibility

The lock (`locks/frozen.lock.json` + `.sha256`) is pre-registration: it records the config, the validation choices, the
SHA-256 of the frozen data and of every source file that can change a result. The holdout refuses to run if the lock
was edited or the config or data changed since, and stamps the lock hash on every output; `metrics.json` also lists
any source file that changed after the lock.

Running the pipeline twice on the same machine gives identical outputs apart from timestamps. On a different OS or CPU
the floating-point results differ in the last digits; on the 2024 validation that moved Precision@30 by one pick in 360
and changed no selection decision (see DECISIONS.md, Reproducibility across machines).

## Data sources

| Source | URL | Used for |
|---|---|---|
| DefiLlama yields API, pool list | `https://yields.llama.fi/pools` | pool ids and static descriptors (chain, project, symbol, stablecoin, exposure, IL risk) |
| DefiLlama yields API, pool history | `https://yields.llama.fi/chart/<pool_id>` | daily TVL, APY, base APY, reward APY |

Free and keyless. Fetched on **24 Nov 2026** (14,920 pools listed, 14,916 with history, 7,483,317 daily rows,
2022-02-11 to 2026-11-24). Fetch time, URL, row counts and SHA-256 hashes are in `data/frozen/MANIFEST.json`. Every as-of-today field in `/pools` (`tvlUsd`, `apy`, `apyPct*`, `mu`, `sigma`, `predictions`, `count`, `apyMean30d`, volumes) is dropped at load.

## The dataset

The submitted dataset is `data/frozen/` (in this repository, about 84 MB). Column types and keys are in `contracts/*.json`.

| File | One row is | Columns |
|---|---|---|
| `pool_daily.parquet` | one pool on one UTC date (7,483,317 rows) | `pool_id`, `date`, `tvl_usd`, `apy`, `apy_base`, `apy_reward` (APYs in %) |
| `pool_meta.parquet` | one pool (14,916 rows) | `pool_id`, `chain`, `project`, `symbol`, `stablecoin`, `exposure`, `il_risk`, `underlying_tokens`, `pool_meta`, `first_seen`, `last_seen`, `n_points` |
| `MANIFEST.json` | the fetch record | source URL, fetch time, row counts, SHA-256 of both files |

To read them: `polars.read_parquet("data/frozen/pool_daily.parquet")` (or pandas with pyarrow).

**One observation of the model** is one (pool, decision date) pair: 67,944 of them over 55 monthly decision dates. The
pipeline builds them into `data/work/frozen/panel.parquet`. A pool is eligible on date *t* with at least $1M TVL and
30 days of history. The 22 features use only days before *t*. The three observed outcomes use days *t* to *t* + 29:

| Outcome | Definition | Used for |
|---|---|---|
| `y_yield` | mean daily APY paid over the 30 days (a pool that has ended earns 0) | the yield every list is judged by; B's regression target |
| `y_collapse` | TVL falls below half its value at *t*, or the history ends, within the 30 days | collapse share; B's classifier target |
| `y_good` | `y_yield` at or above that date's eligible median, and no collapse | Precision@K; the choice of λ on 2024 |

## Layout

```
reproduce.py           the submitted script: runs everything, prints the presented results
picker/fetch.py      download (rate-limited, resumable)        picker/model.py     B: LightGBM + collapse penalty, linear variant
picker/freeze.py     raw JSON -> Parquet + manifest            picker/rules.py     A, R1, R2, and C's diversification
picker/panel.py      features (< t) and outcomes (>= t)        picker/evaluate.py  validation, lock, one-time holdout
picker/motifs.py     e-means trajectory motifs                 picker/figures.py   figures stamped with source and lock
picker/synth.py      synthetic data in the API's exact format  run_all.py          one command, end to end
picker/load.py       contract validator (contracts/*.json)     config/default.yaml every tunable
tests/               leakage, outcomes, rules, lock, contracts, fold and allow-list guards
dashboard/           React + three.js dashboard (see below); dashboard/scripts/export_data.py feeds it
```

## The whole project explained (PDF)

`docs/Picking-Where-to-Deposit-Explained.pdf` explains the project from first principles (interest and APY, risk, DeFi, regression
to the mean, the models, leakage, the bootstrap) through the experiment and every finding, for a reader new to the field.
Every number in it is filled in from `reports/` and `data/` when it is built:
`.venv/Scripts/python docs/explainer/make_figures.py` then `.venv/Scripts/python docs/explainer/build.py` (needs Chrome).

## Dashboard

`dashboard/` is a React + TypeScript app (Vite) with hand-built D3/SVG charts on one shared chart core and two three.js
figures on one shared 3D stage. The first visit of a session opens with a short, skippable boot animation (pools are
scanned, rule A takes its 30, the model takes its 30; never shown with reduced motion). The landing page (`/`) describes
the project, replays the same picking story on the latest month's real pools on a desktop of draggable windows, and
gives the headline result and an honesty FAQ. Then four sections:

- **Verdict** (`/verdict`): the result as one sentence and three figures (B − A and B − R2 with their 95% intervals, collapse share),
  then realised APY per month with the paired B − A gap beneath it on the same axis (one crosshair reads both; the
  figures follow it), promised against paid, what B swapped out of A's list, what each list held, and every approach in one table.
- **Explorer** (`/explore/:date`): pick a held-out month from a strip of B − A bars; the 3D cloud of every eligible pool
  (placed only by what was known on the day, coloured by who picked it or by what it paid next) with real axes, back-wall
  grids, drop lines, view presets, zoom, reset, auto-rotate and full screen; a rail with the month's figures, layer
  toggles and the pool under the pointer; the lists side by side, sortable. Any pool opens in a side drawer at
  `/pool/:id` (daily APY, capped at 1,000% like the pipeline, and TVL) without leaving the month.
- **Robustness**: every approach by month for any list size and measure, a forest plot of every gap for the main run
  and both sensitivity runs (optionally by year), list size, the yield–risk dial, and the summary table.
- **Method**: Pipeline (the eight steps, the shape-training timeline, what the tests guarantee), Motifs (a real
  pool-month as its 60-number vector, all 64 shapes in 3D linked to a scatter, e-means against Lloyd, the ablation),
  Selection (how λ and the trees were chosen, the purged folds) and Data (counts, survivorship, eligible pools per month,
  sources, frozen-file and lock hashes).

Old links (`/months`, `/strategies`, `/data`, `/model`, `/motifs`) redirect to their new homes.

Design: a machine-room terminal language (after typesafe.ai). Paper and graphite grounds; pink marks model B and
whatever you are touching (window title bars, plates, chips and clickable rows turn pink on hover or focus); sage
dot-grid plates hold the headline figures; every section is a window whose title bar names the pipeline file its numbers
came from. Series: B pink, A ink, R2 blue, C pale pink dashed, R1 grey, B lin deep rose dotted; green marks gains, red
collapse. Both 3D views sit on a graphite dot-grid display. Dark mode is the same design on graphite, toggled in the
masthead. Type is Host Grotesk (headings and body), Fragment Mono (labels, chart ticks) and VT323 (window title bars
only). Tokens live in `src/design/tokens.css`; components use CSS modules.

Typography and accessibility follow the UX4G guidelines (uxdt.nic.in) where the design allows: 16px body text with 1.5
line height, sizes in rem, every text colour at 4.5:1 contrast or better, 48px touch targets on touch screens,
a skip link, keyboard operation of every chart and control, and a text-size switch (A / A+) in the masthead.
`npm test` runs 54 unit tests (data selectors, formatting, the verdict rule, the 3D coordinate mapping and label layout).

`npm run data` runs `dashboard/scripts/export_data.py`, which copies numbers from the pipeline's files into JSON; the
dashboard computes no metric, and every panel names its source file. **Until the holdout has been scored, the export
contains nothing dated on or after 1 Jan 2025** (no 2025–26 outcomes, no 2025–26 daily history), so browsing the
dashboard before the lock cannot contaminate the one-time test. The built site (`npm run build`, output in `dashboard/dist/`) is static and works
from any folder.

## Outputs

| File | What it holds |
|---|---|
| `reports/selection.json` | everything chosen on 2024 validation: hyperparameters, λ table, motif ablation, the rules on the same months |
| `reports/metrics.json` | the holdout result: summary per approach and K, paired gaps with bootstrap 95% intervals and Wilcoxon p, by year, composition, swaps |
| `reports/sensitivity/<name>/metrics.json` | the same, with no APY cap, and with only pools of TVL ≥ $10M (capacity) |
| `reports/tables/` | monthly metrics, shortlists, predictions, Jaccard, dropped/added pools, B under every λ |
| `reports/tables/shortlists_A_vs_B.csv` | the two shortlists, readable: rank, chain, project, symbol, advertised and realised APY, collapsed (written by `reproduce.py`) |
| `reports/tables/rtm_by_apy_percentile.csv` | advertised vs paid by APY percentile, slide 4 (written by `reproduce.py`) |
| `reports/figures/` | fig1 monthly yield · fig2 summary · fig3 B − A gap · fig4 K · fig5 composition · fig6 overlap · fig7 swaps · fig8 motifs · fig9 sensitivity |

## Approaches (K = 10, 30, 50)

| | Rule |
|---|---|
| A | top K by headline APY (the required baseline) |
| R1 | top K by TVL |
| R2 | top K by base APY among pools with TVL >= $10M |
| B | LightGBM yield prediction − λ × LightGBM collapse probability; λ and hyperparameters chosen on 2024 |
| C | B with at most 3 pools per project and 10 per chain |
| B_lin | ridge + logistic regression, same information |

## What the tests guarantee

- Future-shuffle: scrambling or deleting any data on or after t leaves every feature at t bit-identical. Planting a one-day leak makes this test fail; that was checked.
- Outcome definitions give the hand-computed answer for a pool that dies, short and long gaps, a dip-and-recover, and a pool alive to the snapshot.
- Shortlists are well formed; R2 and C respect their filters and caps.
- The holdout refuses to run with no lock, an edited lock, a changed config or changed data.
- No 2025–26 date reaches any training or validation fold, and every fold is purged (a planted leak trips the check).
- The holdout motif codebook is fitted only on windows before 1 Jan 2025: scrambling later data leaves its training set bit-identical.
- Only allow-listed features can reach a model; the four files meet their contracts, and drift (a missing or extra column, wrong type, duplicate key) is rejected.

## Not done yet (honest list)

- The rolling-refit variant (optional in the brief).
- Live system: hourly ingestor, LLM briefs and router, API, paper-trading ledger. The dashboard has no Live or System page for that reason.
- Everything under `reports/synthetic/` comes from synthetic data and is a plumbing check, not a finding.

## Known limitations

Survivorship (`/pools` lists only pools alive today: only 37 of 14,916 listed pools have a history that ended early, so
pools that died before the snapshot are almost all missing and collapse rates are lower bounds), APY is not total return (price risk and impermanent loss aren't modelled), capacity (small pools can't absorb large deposits; see the TVL ≥ $10M sensitivity run), equal weights, DefiLlama data can be revised, and K = 30 is assumed.
