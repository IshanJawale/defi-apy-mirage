# Picking Where to Deposit

Ranking DeFi yield pools for a treasury that can fund only K = 30 of them. Team project, *Machine Learning for Business Analytics*, Plaksha MS-AI, Monsoon 2026.

On the 1st of each month the treasury picks 30 pools to hold for 30 days, using only what was published before that day. We compare the naive rule (top 30 by headline APY) with a model that predicts realised yield and collapse risk, on 22 held-out months (Jan 2025 – Oct 2026), judged only by what the pools actually paid.

## Run it

```bash
# 1. environment (Python 3.11+; uv recommended)
uv venv && source .venv/bin/activate
uv pip install -e ".[dev]"
#    without uv / on Windows: python -m venv .venv; .venv\Scripts\python -m pip install -e ".[dev]"
#    macOS: if `import lightgbm` fails with a libomp error, run `brew install libomp`
#    macOS < 15: faiss-cpu 1.16 has no wheel, so motifs fall back to scikit-learn k-means (recorded in reports)

# 2. plumbing check on synthetic data (about 30 s, no network)
python run_all.py --synthetic --check --auto-lock

# 3. real data (needs network; 14,920 pools, about 5 hours at the ~0.8 charts/s observed against a 1.5/s cap)
python -m picker.fetch pools
python -m picker.fetch charts            # resumable; failures logged to data/raw/failures.csv
python -m picker.freeze                  # -> data/frozen/*.parquet + MANIFEST.json

# 4. results
python run_all.py --check                # tests, panel, motifs, validation on 2024; stops before the holdout
#    review reports/selection.json, then lock (one time only):
python -m picker.evaluate lock
python run_all.py                        # holdout, sensitivity runs, figures -> reports/

# 5. dashboard (Node 20+; reads only the files above, no network at run time)
cd dashboard
npm install                              # once
npm run data                             # export the results above to dashboard/public/data/ (rerun after each pipeline run)
npm run dev                              # http://localhost:5173   (or: npm run build && npm run preview)
```

The lock (`locks/frozen.lock.json` + `.sha256`) is pre-registration: it records the config, the validation choices, the
SHA-256 of the frozen data and of every source file that can change a result. The holdout refuses to run if the lock
was edited or the config or data changed since, and stamps the lock hash on every output; `metrics.json` also lists
any source file that changed after the lock.

`run_all.py` rebuilds everything from `data/frozen/` with no network and no API keys. Running it twice on the same machine gives identical outputs apart from timestamps. On a different OS or CPU the floating-point results differ in the last digits; on the 2024 validation that moved Precision@30 by one pick in 360 and changed no selection decision (see DECISIONS.md, Reproducibility across machines).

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

`dashboard/` is a React + TypeScript app (Vite), with hand-built D3/SVG charts and two three.js scenes:

- **Overview**: the headline B − A gap with its bootstrap interval, months won, a strategy list with sparklines, monthly
  realised yield, the monthly gaps, fixed-rule verdicts against A and R2, and validation against holdout.
- **Strategies**: every approach at K = 10/30/50 by month, K sensitivity, the paired gaps for the main run and each
  sensitivity run, and the λ dial (B's list under every λ in the grid; only the locked λ is a result).
- **Months**: the 3D *opportunity cloud* (every eligible pool placed only by what was known at t: headline APY, TVL,
  reward share), showing A's and B's picks, then "reveal outcomes" to colour each pool by what it went on to do; and
  the A, B and C lists side by side with advertised against paid yield.
- **Pool**: one pool's daily APY (headline, base, reward) and TVL, with the dates A or B picked it, and a table of
  what was known and what happened at every decision date.
- **Model selection**, **Motifs** (a 3D landscape of the 64 trajectory shapes, ordered by how often a collapse
  followed) and **Data** (sources, counts, survivorship, the frozen-file and lock hashes).
- **Method**: the eight pipeline steps, a real pool-month turned into its 60-number motif vector and matched to its
  nearest centroid, the two codebooks on a timeline, e-means against Lloyd's k-means (measured), the motif ablation, and
  the leakage guards.

`npm run data` runs `dashboard/scripts/export_data.py`, which copies numbers from the pipeline's files into JSON; the
dashboard computes no metric, and every panel names its source file. **Until the holdout has been scored, the export
contains nothing dated on or after 1 Jan 2025** (no 2025–26 outcomes, no 2025–26 daily history), so browsing the
dashboard before the lock cannot contaminate the one-time test. The design follows Superdesign's Dark Mode UI, Glassmorphism-dashboard, Bento Grid and Aurora recipes (dark only); colours
per approach are fixed across pages (validated palette). The built site (`npm run build`, output in `dashboard/dist/`) is static and works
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
