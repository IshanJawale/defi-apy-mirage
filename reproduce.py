"""Reproduce the principal results of the presentation with one command. No network, no API keys.

    python reproduce.py                  # tests, full pipeline, then print every presented result (~2 minutes)
    python reproduce.py --report-only    # print from the outputs of an earlier run, without rerunning it

Runs `run_all.py --check` on the frozen data and the e-means vs Lloyd timing, then prints the numbers
slide by slide (slide numbers follow presentation/deck.pdf) and writes two tables beside the others:

    reports/tables/shortlists_A_vs_B.csv      the two top-30 shortlists of every holdout month, with pool names
    reports/tables/rtm_by_apy_percentile.csv  advertised vs paid by APY percentile (slide 4's chart)

Nothing here chooses, fits or scores anything: it reads what the locked pipeline wrote. It lives outside
picker/ so that the files whose hashes the lock records stay exactly as locked.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys

import polars as pl

from picker import config, motifs

SOURCE = "frozen"
NAMES = {"A": "A  top headline APY", "R1": "R1 largest TVL", "R2": "R2 base APY, TVL >= $10M",
         "B": "B  model", "C": "C  B, diversified", "B_lin": "B  linear"}


def title(text: str) -> None:
    print(f"\n{text}\n{'-' * len(text)}")


def gap_line(label: str, g: dict) -> str:
    lo, hi = g["ci95"]
    p = f", Wilcoxon p {g['wilcoxon_p']:.5f}" if g.get("wilcoxon_p") is not None else ""
    return (f"{label:10s} {g['mean']:+8.2f} APY points   95% CI [{lo:+.2f}, {hi:+.2f}]   "
            f"ahead in {g['months_won']} of {g['months']} months{p}")


def named_shortlists(shortlists: pl.DataFrame, panel: pl.DataFrame, meta: pl.DataFrame, k: int) -> pl.DataFrame:
    """A's and B's top-k for every holdout month, one row per pick, readable without the pipeline."""
    two = shortlists.filter((pl.col("k") == k) & pl.col("approach").is_in(["A", "B"]))
    both = two.group_by("decision_date", "pool_id").agg((pl.len() == 2).alias("in_both_lists"))
    return (
        two.join(both, on=["decision_date", "pool_id"])
        .join(panel.select("pool_id", "decision_date", "apy_now", "tvl_now", "y_yield", "y_collapse", "y_good"),
              on=["pool_id", "decision_date"], how="left")
        .join(meta.select("pool_id", "chain", "project", "symbol"), on="pool_id", how="left")
        .sort("decision_date", "approach", "rank")
        .select("decision_date", "approach", "rank", "chain", "project", "symbol",
                pl.col("apy_now").alias("headline_apy_at_decision"), pl.col("tvl_now").alias("tvl_usd_at_decision"),
                pl.col("y_yield").alias("realised_apy_next_30d"), pl.col("y_collapse").alias("collapsed"),
                pl.col("y_good").alias("good_pick"), "in_both_lists", "pool_id")
    )


def rtm_table(panel: pl.DataFrame) -> pl.DataFrame:
    """20 bins of within-date APY percentile: mean advertised against mean paid."""
    return (
        panel.filter(pl.col("y_yield").is_not_null())
        .with_columns((pl.col("rank_apy") * 20).floor().clip(0, 19).cast(pl.Int32).alias("bin"))
        .group_by("bin")
        .agg(pl.len().alias("pool_months"), pl.col("apy_now").mean().alias("mean_advertised_apy"),
             pl.col("y_yield").mean().alias("mean_realised_apy"))
        .sort("bin")
        .select(((pl.col("bin") + 1) * 5).alias("apy_percentile_upper"), "pool_months",
                "mean_advertised_apy", "mean_realised_apy")
    )


def report(cfg: dict) -> None:
    rep, work = config.reports_dir(cfg, SOURCE), config.work_dir(cfg, SOURCE)
    for needed in (rep / "metrics.json", work / "panel.parquet", work / "motif_profile_ho.csv"):
        if not needed.exists():
            sys.exit(f"missing {needed}: run `python reproduce.py` without --report-only")
    m = json.loads((rep / "metrics.json").read_text())
    sel = json.loads((rep / "selection.json").read_text())
    man = json.loads((config.data_dir(cfg, SOURCE) / "MANIFEST.json").read_text())
    panel = pl.read_parquet(work / "panel.parquet")
    meta = pl.read_parquet(config.data_dir(cfg, SOURCE) / "pool_meta.parquet")
    shortlists = pl.read_parquet(rep / "tables" / "shortlists.parquet")
    k = m["main_k"]
    summ = {r["approach"]: r for r in m["summary"] if r["k"] == k}
    months = m["holdout_months"]
    last = months[-1]

    picks = named_shortlists(shortlists, panel, meta, k)
    picks.write_csv(rep / "tables" / "shortlists_A_vs_B.csv")
    rtm = rtm_table(panel)
    rtm.write_csv(rep / "tables" / "rtm_by_apy_percentile.csv")

    print("\n" + "=" * 100 + "\nPRINCIPAL RESULTS (every yield is an APY in %; gaps are APY percentage points)\n" + "=" * 100)

    title("The decision and the data (slides 2, 6, 7)")
    print(f"Pick K = {k} pools on the 1st of each month and hold them {cfg['decision']['horizon_days']} days.")
    print(f"Source: {man['data_source']} ({man['source_url']}), snapshot {man['snapshot_date']}")
    print(f"Pools listed {man['pools_listed']:,}; with history {man['pools_with_history']:,}; "
          f"daily rows {man['daily_rows']:,} ({man['first_date']} to {man['last_date']})")
    n_features = sum(not f.startswith("motif_") for f in cfg["feature_allow_list"])
    print(f"Panel {panel.height:,} eligible pool-months over {panel['decision_date'].n_unique()} decision dates; "
          f"{n_features} features; daily APY capped at {cfg['cleaning']['apy_cap']:,.0f}%")
    last_panel = panel.filter(pl.col("decision_date").cast(pl.String) == last)
    print(f"Eligible pools on {last}: {last_panel.height:,}")

    title("Why the top of the list disappoints (slide 4)")
    a = summ["A"]
    print(f"A's top {k}: advertised {a['mean_headline']:.1f}%, paid {a['mean_yield']:.1f}% "
          f"({a['mean_yield'] / a['mean_headline']:.0%} kept)")
    print(f"{'APY percentile':>16s} {'advertised':>12s} {'paid':>10s}")
    for r in rtm.iter_rows(named=True):
        print(f"{r['apy_percentile_upper']:>16d} {r['mean_advertised_apy']:>11.3f}% {r['mean_realised_apy']:>9.3f}%")

    title("Choices made on 2024 only, then locked (slides 8, 9)")
    chosen = sel["feature_sets"][sel["chosen_feature_set"]]
    n_picks = k * sum(len(f["months"]) for f in sel["folds"])
    for name, fs in sel["feature_sets"].items():
        print(f"{name:15s} good picks {round(fs['validation_precision_at_k'] * n_picks)} of {n_picks}, "
              f"paid {fs['validation_mean_yield']:.1f}%")
    val_a = next(r["mean_yield"] for r in sel["rules_on_validation"] if r["approach"] == "A" and r["k"] == k)
    print(f"Chosen: {sel['chosen_feature_set']}, lambda = {chosen['lambda']:g} (linear variant: {sel['linear']['lambda']:g})")
    print(f"2024: B paid {chosen['validation_mean_yield']:.1f}%, A paid {val_a:.1f}% "
          f"(gap {chosen['validation_mean_yield'] - val_a:+.2f})")
    print(f"Within-month Spearman on 2024: LightGBM {chosen['regressor']['spearman']:.2f}, "
          f"linear {sel['linear']['spearman']:.2f}")
    print(f"Lock {m['STAMP']['lock_sha256'][:16]}...; locked code changed since: "
          f"{m['STAMP']['code_changed_since_lock'] or 'none'}")

    title(f"Headline: {len(months)} held-out months, {months[0]} to {last} (slide 11)")
    g = m["gap_B_minus_A"]
    print(f"B paid {summ['B']['mean_yield']:.1f}%   A paid {a['mean_yield']:.1f}%")
    print(gap_line("B - A", g))
    print("By year: " + ", ".join(f"{y} {v:+.2f}" for y, v in g["by_year"].items()))
    worst = min(g["per_month"], key=g["per_month"].get)
    best = max(g["per_month"], key=g["per_month"].get)
    print(f"Worst month {worst} {g['per_month'][worst]:+.2f}; best month {best} {g['per_month'][best]:+.2f}")

    title("How B wins (slide 12)")
    for appr in ("A", "B", "R2"):
        s = summ[appr]
        print(f"{NAMES[appr]:26s} advertised {s['mean_headline']:6.1f}%  paid {s['mean_yield']:6.1f}%  "
              f"kept {s['mean_yield'] / s['mean_headline']:.0%}")
    print(f"Mean Jaccard overlap of A and B: {m['jaccard_A_B_mean']:.2f}")
    for key, label in (("dropped_from_A", "Dropped from A"), ("added_by_B", "Added by B")):
        d = m[key]
        print(f"{label:15s} {d['pools']} pool-months, paid {d['mean_yield']:.1f}%, collapsed {d['collapse_share']:.1%}")

    title(f"Every approach, top {k} (slide 13)")
    print(f"{'approach':26s} {'paid':>8s} {'collapsed':>10s} {'Precision@K':>12s}")
    for appr in sorted(summ, key=lambda x: -summ[x]["mean_yield"]):
        s = summ[appr]
        print(f"{NAMES[appr]:26s} {s['mean_yield']:7.1f}% {s['collapse_share']:>10.1%} {s['precision_at_k']:>12.1%}")
    for label, key in (("B lin - A", "gap_B_lin_minus_A"), ("C - A", "gap_C_minus_A"),
                       ("B - R2", "gap_B_minus_R2"), ("R2 - A", "gap_R2_minus_A")):
        print(gap_line(label, m[key]))
    print("What the lists look like (medians over all picks):")
    for c in m["composition"]:
        print(f"  {c['approach']:3s} headline {c['median_headline_apy']:6.1f}%  TVL ${c['median_tvl_usd'] / 1e6:5.1f}M  "
              f"reward share {c['median_reward_share']:.0%}  stablecoin {c['stablecoin_share']:.1%}  "
              f"chains {', '.join(c['top_chains'])}")

    title("Does it survive other choices? (slide 14)")
    print(gap_line("Main", m["gap_B_minus_A"]))
    for name in cfg.get("sensitivity") or {}:
        s = json.loads((rep / "sensitivity" / name / "metrics.json").read_text())
        print(gap_line(name, s["gap_B_minus_A"]))
    for kk in cfg["decision"]["k_values"]:
        row = {r["approach"]: r["mean_yield"] for r in m["summary"] if r["k"] == kk}
        print(f"Top {kk}: B {row['B']:.1f}%   A {row['A']:.1f}%")

    title(f"The two shortlists on {last} (slides 2, 10)")
    month = picks.filter(pl.col("decision_date").cast(pl.String) == last)
    monthly = pl.read_csv(rep / "tables" / "monthly.csv").filter(
        (pl.col("k") == k) & (pl.col("decision_date") == last))
    for appr in ("B", "A", "R2"):
        r = monthly.filter(pl.col("approach") == appr).row(0, named=True)
        print(f"{appr:3s} paid {r['mean_yield']:6.1f}%, {r['collapse_share']:.0%} collapsed")
    sets = {x: set(month.filter(pl.col("approach") == x)["pool_id"]) for x in ("A", "B")}
    shared = sets["A"] & sets["B"]
    print(f"Shared {len(shared)}; only A {len(sets['A'] - shared)}; only B {len(sets['B'] - shared)}; "
          f"Jaccard {len(shared) / len(sets['A'] | sets['B']):.2f}")
    for appr in ("A", "B"):
        print(f"\n{NAMES[appr]}   (* = in both lists)")
        print(f"{'rank':>4s}   {'chain':12s} {'project':22s} {'symbol':20s} {'headline':>9s} {'paid':>8s} collapsed")
        for r in month.filter(pl.col("approach") == appr).iter_rows(named=True):
            print(f"{r['rank']:>4d} {'*' if r['in_both_lists'] else ' '} {r['chain'][:12]:12s} {r['project'][:22]:22s} "
                  f"{(r['symbol'] or '')[:20]:20s} {r['headline_apy_at_decision']:8.1f}% "
                  f"{r['realised_apy_next_30d']:7.1f}% {'yes' if r['collapsed'] else ''}")

    title("Motifs (e-means), tried and dropped (speaker notes and Q&A)")
    info = json.loads((work / "motifs_info.json").read_text())["ho"]
    prof = pl.read_csv(work / "motif_profile_ho.csv")
    print(f"{cfg['motifs']['k']} shapes fitted on {info['fit_rows']:,} windows before {info['cutoff']} with {info['algorithm']}")
    print(f"Collapse share after a shape, training months only: {prof['collapse_rate'].min():.1%} to "
          f"{prof['collapse_rate'].max():.1%}")
    bench_path = work / "motif_benchmark.json"
    if bench_path.exists():
        b = json.loads(bench_path.read_text())
        print(f"Timing on this machine: e-means {b['e_means']['seconds']} s (error {b['e_means']['test_mse']:.3f}), "
              f"Lloyd {b['lloyd_25_iter']['seconds']} s (error {b['lloyd_25_iter']['test_mse']:.3f}). "
              "Seconds vary by machine; the errors are on a training sample.")

    print(f"\nTables: {rep / 'tables'}\nFigures: {rep / 'figures'}\nFull numbers: {rep / 'metrics.json'}")


def main() -> None:
    # Pool symbols contain characters that a legacy Windows console cannot encode.
    sys.stdout.reconfigure(errors="replace")
    ap = argparse.ArgumentParser(description="Reproduce and print the principal results of the presentation.")
    ap.add_argument("--report-only", action="store_true", help="print from an earlier run's outputs")
    args = ap.parse_args()
    cfg = config.load()
    if not args.report_only:
        r = subprocess.run([sys.executable, str(config.ROOT / "run_all.py"), "--check"], cwd=config.ROOT)
        if r.returncode:
            sys.exit(r.returncode)
        print("\n== e-means vs Lloyd timing", flush=True)
        try:
            motifs.benchmark(cfg, SOURCE)
        except ImportError:  # no faiss e-means wheel (older macOS); the timing is not part of any result
            (config.work_dir(cfg, SOURCE) / "motif_benchmark.json").unlink(missing_ok=True)
            print("   skipped: faiss e-means is not available on this machine")
    report(cfg)


if __name__ == "__main__":
    main()
