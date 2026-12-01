"""Collect every number the deck shows into presentation/deck_data.json, straight from the pipeline's outputs.

Run with the project's venv:  .venv/Scripts/python presentation/deck_data.py
Nothing here chooses or fits anything; it copies from reports/ and summarises panel.parquet the same way
docs/explainer/make_figures.py does for its regression-to-the-mean figure.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

import numpy as np
import polars as pl
import yaml

ROOT = Path(__file__).resolve().parents[1]
REP = ROOT / "reports"


def main() -> None:
    m = json.loads((REP / "metrics.json").read_text())
    sel = json.loads((REP / "selection.json").read_text())
    man = json.loads((ROOT / "data" / "frozen" / "MANIFEST.json").read_text())
    k = m["main_k"]
    summ = {r["approach"]: r for r in m["summary"] if r["k"] == k}
    by_k = {f'{r["approach"]}_{r["k"]}': r["mean_yield"] for r in m["summary"]}

    monthly: dict[str, dict[str, float]] = {}
    with open(REP / "tables" / "monthly.csv", newline="") as f:
        for r in csv.DictReader(f):
            if int(r["k"]) == k:
                monthly.setdefault(r["decision_date"][:10], {})[r["approach"]] = float(r["mean_yield"])
    months = m["holdout_months"]

    # regression to the mean: 20 bins of within-date APY percentile, mean advertised vs realised (as in make_figures.fig_rtm)
    panel = pl.read_parquet(ROOT / "data" / "work" / "frozen" / "panel.parquet").filter(pl.col("y_yield").is_not_null())
    g = (panel.with_columns((pl.col("rank_apy") * 20).floor().clip(0, 19).cast(pl.Int32).alias("bin"))
         .group_by("bin").agg(pl.col("apy_now").mean().alias("adv"), pl.col("y_yield").mean().alias("paid")).sort("bin"))

    sens = {}
    for p in sorted((REP / "sensitivity").glob("*/metrics.json")):
        s = json.loads(p.read_text())["gap_B_minus_A"]
        sens[p.parent.name] = {"mean": s["mean"], "ci": s["ci95"]}

    gap = m["gap_B_minus_A"]
    out = {
        "k": k,
        "months": months,
        "series": {a: [monthly.get(mm, {}).get(a) for mm in months] for a in ("B", "A", "R2")},
        "gap": [gap["per_month"].get(mm) for mm in months],
        "gapB_A": {"mean": gap["mean"], "ci": gap["ci95"], "won": gap["months_won"], "n": gap["months"],
                   "p": gap["wilcoxon_p"], "by_year": gap["by_year"]},
        "gapBlin_A": {"mean": m["gap_B_lin_minus_A"]["mean"], "ci": m["gap_B_lin_minus_A"]["ci95"]},
        "gapB_R2": {"mean": m["gap_B_minus_R2"]["mean"], "ci": m["gap_B_minus_R2"]["ci95"]},
        "gapC_A": {"mean": m["gap_C_minus_A"]["mean"], "ci": m["gap_C_minus_A"]["ci95"]},
        "summary": {a: {"paid": r["mean_yield"], "collapse": r["collapse_share"], "headline": r.get("mean_headline"),
                        "precision": r["precision_at_k"]} for a, r in summ.items()},
        "by_k": {kk: {"B": by_k.get(f"B_{kk}"), "A": by_k.get(f"A_{kk}")} for kk in (10, 30, 50)},
        "swap": {"dropped": m["dropped_from_A"], "added": m["added_by_B"], "jaccard": m["jaccard_A_B_mean"]},
        "lambda": m["selection"]["lambda"], "lambda_lin": m["selection"]["linear_lambda"],
        "validation": {fs: {"precision": v["validation_precision_at_k"], "paid": v["validation_mean_yield"]}
                       for fs, v in sel["feature_sets"].items()},
        "val_A": next(r["mean_yield"] for r in sel["rules_on_validation"] if r["approach"] == "A" and r["k"] == k),
        "rtm": {"pct": [(b + 0.5) * 5 for b in g["bin"].to_list()], "adv": g["adv"].to_list(), "paid": g["paid"].to_list()},
        "sensitivity": sens,
        "manifest": {"pools_listed": man["pools_listed"], "daily_rows": man["daily_rows"], "first": man["first_date"],
                     "last": man["last_date"]},
        "stamp": {"lock": m["STAMP"]["lock_sha256"], "scored": m["STAMP"]["scored_at"][:10]},
    }
    full = pl.read_parquet(ROOT / "data" / "work" / "frozen" / "panel.parquet")
    out["panel"] = {"rows": full.height, "dates": full["decision_date"].n_unique()}

    # LightGBM: the fixed settings from the config and what the 2024 folds chose (selection.json)
    cfg = yaml.safe_load((ROOT / "config" / "default.yaml").read_text())
    chosen = sel["feature_sets"][sel["chosen_feature_set"]]
    out["lgbm"] = {"n_estimators": cfg["model"]["n_estimators"], "learning_rate": cfg["model"]["learning_rate"],
                   "huber_alpha": cfg["model"]["huber_alpha"], "grid": cfg["model"]["grid"],
                   "regressor": chosen["regressor"], "classifier": chosen["classifier"],
                   "spearman_linear": sel["linear"]["spearman"]}

    # e-means motifs: the holdout codebook's centres, and the shapes least and most often followed by a collapse
    work = ROOT / "data" / "work" / "frozen"
    cents = np.load(work / "motif_centroids_ho.npy")
    prof = pl.read_csv(work / "motif_profile_ho.csv").sort("collapse_rate")
    info = json.loads((work / "motifs_info.json").read_text())
    bench = json.loads((work / "motif_benchmark.json").read_text())
    lo, hi = prof.row(0, named=True), prof.row(-1, named=True)
    out["motifs"] = {"k": cfg["motifs"]["k"], "window": cfg["motifs"]["window_days"], "epochs": cfg["motifs"]["nepochs"],
                     "info": info, "bench": bench,
                     "lo": {"id": lo["motif_id"], "collapse": lo["collapse_rate"], "rows": lo["rows"], "shape": cents[lo["motif_id"]].tolist()},
                     "hi": {"id": hi["motif_id"], "collapse": hi["collapse_rate"], "rows": hi["rows"], "shape": cents[hi["motif_id"]].tolist()}}
    (Path(__file__).parent / "deck_data.json").write_text(json.dumps(out, indent=1))
    print("wrote presentation/deck_data.json:", {kk: (v if not isinstance(v, (list, dict)) else "…") for kk, v in out.items()})


if __name__ == "__main__":
    main()
