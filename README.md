# Picking Where to Deposit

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
python run_all.py --check
```

This runs the 25 tests, then rebuilds the panel, the motifs and the 2024 validation from `data/frozen/`, checks the lock,
scores the holdout with the locked choices, runs the two sensitivity variants and draws the figures into `reports/`.
The results are identical to the committed ones apart from the run timestamps (checked from a fresh clone). On Windows,
git may list the regenerated CSV tables as modified; that is line endings only.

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

## Layout

```
picker/fetch.py      download (rate-limited, resumable)        picker/model.py     B: LightGBM + collapse penalty, linear variant
picker/freeze.py     raw JSON -> Parquet + manifest            picker/rules.py     A, R1, R2, and C's diversification
picker/panel.py      features (< t) and outcomes (>= t)        picker/evaluate.py  validation, lock, one-time holdout
picker/motifs.py     e-means trajectory motifs                 picker/figures.py   figures stamped with source and lock
picker/synth.py      synthetic data in the API's exact format  run_all.py          one command, end to end
picker/load.py       contract validator (contracts/*.json)     config/default.yaml every tunable
tests/               leakage, outcomes, rules, lock, contracts, fold and allow-list guards
dashboard/           React + three.js dashboard (see below); dashboard/scripts/export_data.py feeds it
```

## Dashboard

`dashboard/` is a React + TypeScript app (Vite) with hand-built D3/SVG charts and two three.js figures. Five pages:

- **Overview**: one giant figure, B's realised APY, above a chart of every month; move across the chart and the figure
  follows the month under the cursor. Then the gaps against A and R2 with their intervals, promised against paid,
  every approach in one table, and the 3D cloud of the latest month.
- **Months**: pick a held-out month from a bar chart of B − A; what A, B and R2 paid; the 3D cloud of every eligible
  pool (placed only by what was known on the day, coloured by who picked it or by what it paid next); the lists side by
  side with advertised against paid. Each pool opens its own page (daily APY, capped at 1,000% like the pipeline, and TVL).
- **Strategies**: every approach by month for any list size and measure, the gaps with intervals for the main run and
  both sensitivity runs, list size, and the yield–risk dial.
- **Method**: the eight pipeline steps, a real pool-month turned into its 60-number motif vector, the two sets of shapes
  on a timeline, e-means against Lloyd's k-means (measured), all 64 shapes in 3D, the motif ablation, how λ and the trees
  were chosen, and what the tests guarantee.
- **Data**: sources, counts, survivorship, eligible pools per month, and the frozen-file and lock hashes.

Design: white paper and black ink (or the same design inverted in dark mode, toggled in the top bar), colour only for
B (blue) and A (orange), everything else grey with direct labels; one typeface, Archivo, using its width axis; no cards,
shadows or gradients. Charts, tables and 3D figures use the full window width; running text keeps a reading measure.

`npm run data` runs `dashboard/scripts/export_data.py`, which copies numbers from the pipeline's files into JSON; the
dashboard computes no metric, and every panel names its source file. **Until the holdout has been scored, the export
contains nothing dated on or after 1 Jan 2025** (no 2025–26 outcomes, no 2025–26 daily history), so browsing the
dashboard before the lock cannot contaminate the one-time test. Colours per approach are fixed across pages (validated palette). The built site (`npm run build`, output in `dashboard/dist/`) is static and works
from any folder.

## Outputs

| File | What it holds |
|---|---|
| `reports/selection.json` | everything chosen on 2024 validation: hyperparameters, λ table, motif ablation, the rules on the same months |
| `reports/metrics.json` | the holdout result: summary per approach and K, paired gaps with bootstrap 95% intervals and Wilcoxon p, by year, composition, swaps |
| `reports/sensitivity/<name>/metrics.json` | the same, with no APY cap, and with only pools of TVL ≥ $10M (capacity) |
| `reports/tables/` | monthly metrics, shortlists, predictions, Jaccard, dropped/added pools, B under every λ |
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
