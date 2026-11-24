"""Export the pipeline's outputs as compact JSON for the web dashboard.

    .venv/Scripts/python dashboard/scripts/export_data.py            # every source that has results
    .venv/Scripts/python dashboard/scripts/export_data.py --all-histories

Reads only files the Python core wrote (reports/, data/work/, data/frozen/) and copies their numbers;
it computes no metric. Writes dashboard/public/data/<source>/.

Holdout guard: until a source's holdout has been scored (reports/metrics.json exists), nothing dated on
or after split.holdout_start is exported - no 2025-26 outcomes and no 2025-26 daily history - so that
browsing the dashboard before the lock cannot contaminate the one-time test.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import shutil
import sys
from pathlib import Path

import numpy as np
import polars as pl

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from picker import config  # noqa: E402

OUT = ROOT / "dashboard" / "public" / "data"
SOURCES = {"frozen": {"label": "Real data", "reports": "reports", "work": "data/work/frozen", "data": "data/frozen"},
           "synthetic": {"label": "Synthetic (plumbing check)", "reports": "reports/synthetic",
                         "work": "data/work/synthetic", "data": "data/synthetic"}}


def r(x, sig: int = 5):
    """Round to `sig` significant digits for a smaller file; None/NaN -> None."""
    if x is None:
        return None
    if isinstance(x, (bool, np.bool_)):
        return bool(x)
    if isinstance(x, (int, np.integer)):
        return int(x)
    if isinstance(x, (float, np.floating)):
        if math.isnan(x) or math.isinf(x):
            return None
        if x == 0:
            return 0.0
        return float(f"{x:.{sig}g}")
    if isinstance(x, (dt.date, dt.datetime)):
        return x.isoformat()[:10]
    return x


def columnar(df: pl.DataFrame) -> dict:
    return {"cols": df.columns, "rows": [[r(v) for v in row] for row in df.iter_rows()]}


def write(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":"), default=r))


def read_json(path: Path):
    return json.loads(path.read_text()) if path.exists() else None


def motif_example(cfg, data, panel, motifs, lists, met, scored, holdout_start):
    """One real window, turned into its 60-number vector by the pipeline's own functions (picker.motifs), with the
    motif it was assigned to. Display only: shows how a pool-month becomes a motif."""
    if motifs is None:
        return None
    from picker import motifs as M, panel as P
    last_t = panel["decision_date"].max()
    cand = motifs.filter((pl.col("decision_date") == last_t) & pl.col("motif_id_ho").is_not_null())
    have = set(cand["pool_id"].to_list())
    if lists is not None:  # prefer the model's top pick that month
        order = (lists.filter((pl.col("k") == met["main_k"]) & (pl.col("approach") == "B") & (pl.col("decision_date") == last_t))
                 .sort("rank")["pool_id"].to_list())
        order = [x for x in order if x in have]
    else:  # otherwise the largest pool
        order = (cand.join(panel.filter(pl.col("decision_date") == last_t).select("pool_id", "tvl_now"), on="pool_id")
                 .sort("tvl_now", descending=True)["pool_id"].to_list())
    w = M.W
    cap = cfg["cleaning"]["apy_cap"] or float("inf")
    daily_all = pl.scan_parquet(data / "pool_daily.parquet").filter(pl.col("pool_id").is_in(order[:60]))
    if not scored:
        daily_all = daily_all.filter(pl.col("date") < holdout_start)
    cal = M._calendar(P.clean(daily_all.collect(), cfg), cfg)
    pick = None
    for pid in order[:60]:  # the first candidate whose window shows a shape: APY moves and never touches the cap
        if pid not in cal:
            continue
        d0, apy, tvl = cal[pid]
        e = int((np.datetime64(last_t, "D") - d0).astype(int))
        vec, ok = M._vectors(apy, tvl, np.array([e]))
        if not len(ok):
            continue
        raw = np.expm1(apy[e - w:e]) * 100
        if raw.max() >= cap * 0.999 or np.std(vec[0][:w]) < 0.5:
            continue
        pick = (pid, d0, apy, tvl, e, vec)
        break
    if pick is None:
        return None
    pid, d0, apy, tvl, e, vec = pick
    row = cand.filter(pl.col("pool_id") == pid).row(0, named=True)
    return {
        "pool_id": pid, "date": last_t.isoformat(), "window_days": w,
        "apy_pct": [r(float(np.expm1(v) * 100), 4) for v in apy[e - w:e]],
        "tvl_usd": [r(float(np.exp(v)), 4) for v in tvl[e - w - 1:e]],
        "vector": [round(float(v), 3) for v in vec[0]],
        "motif_id": int(row["motif_id_ho"]), "distance": r(row["motif_dist_ho"], 4),
    }


def export(source: str, all_histories: bool, cfg: dict) -> dict | None:
    s = SOURCES[source]
    rep, work, data = ROOT / s["reports"], ROOT / s["work"], ROOT / s["data"]
    sel, met = read_json(rep / "selection.json"), read_json(rep / "metrics.json")
    manifest = read_json(data / "MANIFEST.json")
    if manifest is None or not (work / "panel.parquet").exists():
        return None
    out = OUT / source
    shutil.rmtree(out, ignore_errors=True)
    holdout_start = cfg["split"]["holdout_start"]
    scored = met is not None
    visible = (lambda e: e) if scored else (lambda e: e.filter(pl.col("decision_date") < holdout_start))

    panel = visible(pl.read_parquet(work / "panel.parquet"))
    meta = pl.read_parquet(data / "pool_meta.parquet")
    pred = pl.read_parquet(rep / "tables" / "predictions.parquet") if scored and (rep / "tables" / "predictions.parquet").exists() else None
    motifs = pl.read_parquet(work / "motifs.parquet") if (work / "motifs.parquet").exists() else None
    lists = pl.read_parquet(rep / "tables" / "shortlists.parquet") if scored else None

    # ---------------------------------------------------------------- pools index (all panel pools)
    pools = (meta.join(panel.select("pool_id").unique(), on="pool_id", how="semi")
             .select("pool_id", "symbol", "project", "chain", "stablecoin", "exposure", "first_seen", "last_seen")
             .sort("pool_id"))
    idx = {p: i for i, p in enumerate(pools["pool_id"])}
    write(out / "pools.json", columnar(pools))

    # ---------------------------------------------------------------- per-month opportunity cloud
    feats = ["apy_now", "apy_base_now", "reward_share", "tvl_now", "apy_sd_30", "tvl_chg_30", "rank_apy",
             "y_yield", "y_collapse", "y_good"]
    cloud = panel.select("pool_id", "decision_date", *feats)
    if motifs is not None:
        cloud = cloud.join(motifs.select("pool_id", "decision_date", pl.col("motif_id_ho").alias("motif")),
                           on=["pool_id", "decision_date"], how="left")
    if pred is not None:
        cloud = cloud.join(pred.select("pool_id", "decision_date", "yhat", "phat", "score_B"),
                           on=["pool_id", "decision_date"], how="left")
    if lists is not None:
        k = met["main_k"]
        main = lists.filter(pl.col("k") == k)
        for a in ("A", "B", "C", "R2"):
            ranks = main.filter(pl.col("approach") == a).select("pool_id", "decision_date", pl.col("rank").alias(f"rank_{a}"))
            cloud = cloud.join(ranks, on=["pool_id", "decision_date"], how="left")
    cloud = cloud.with_columns(pl.col("pool_id").replace_strict(idx, return_dtype=pl.Int64).alias("p")).drop("pool_id")
    months = []
    for (t,), g in cloud.sort("decision_date").group_by("decision_date", maintain_order=True):
        g = g.drop("decision_date").select("p", *[c for c in g.columns if c not in ("p", "decision_date")])
        write(out / "months" / f"{t.isoformat()}.json", columnar(g))
        months.append({"date": t.isoformat(), "eligible": g.height,
                       "period": "holdout" if t >= holdout_start else ("validation" if t >= cfg["split"]["validation_start"] else "training"),
                       "capped": int(panel.filter(pl.col("decision_date") == t)["apy_capped_days"].gt(0).sum())})
    write(out / "months.json", months)

    # ---------------------------------------------------------------- results files (copied)
    if sel:
        write(out / "selection.json", sel)
    if scored:
        write(out / "metrics.json", met)
        for name in ("monthly", "summary", "jaccard", "lambda_summary", "lambda_monthly"):
            path = rep / "tables" / f"{name}.csv"
            if path.exists():
                write(out / f"{name}.json", columnar(pl.read_csv(path, try_parse_dates=True)))
        sl = (lists.join(panel.select("pool_id", "decision_date", "apy_now", "reward_share", "tvl_now", "y_yield", "y_collapse"),
                         on=["pool_id", "decision_date"], how="left"))
        if pred is not None:
            sl = sl.join(pred.select("pool_id", "decision_date", "yhat", "phat"), on=["pool_id", "decision_date"], how="left")
        sl = sl.with_columns(pl.col("pool_id").replace_strict(idx, return_dtype=pl.Int64).alias("p")).drop("pool_id")
        write(out / "shortlists.json", columnar(sl.sort("decision_date", "approach", "k", "rank")))
        sens = {p.parent.name: read_json(p) for p in sorted((rep / "sensitivity").glob("*/metrics.json"))}
        write(out / "sensitivity.json", sens)

    # ---------------------------------------------------------------- motifs
    if (work / "motif_centroids_ho.npy").exists():
        cent = np.load(work / "motif_centroids_ho.npy")
        prof = pl.read_csv(work / "motif_profile_ho.csv") if (work / "motif_profile_ho.csv").exists() else None
        write(out / "motifs.json", {
            "centroids": [[round(float(v), 3) for v in row] for row in cent],
            "profile": columnar(prof) if prof is not None else None,
            "info": read_json(work / "motifs_info.json"), "benchmark": read_json(work / "motif_benchmark.json"),
            "example": motif_example(cfg, data, panel, motifs, lists, met, scored, holdout_start)})

    # ---------------------------------------------------------------- daily histories (lazy, per pool)
    if lists is not None and not all_histories:
        wanted = set(lists["pool_id"].unique().to_list())
    elif all_histories:
        wanted = set(pools["pool_id"].to_list())
    else:  # validation-only: the largest and the highest-APY pools of the last visible month
        last = panel.filter(pl.col("decision_date") == panel["decision_date"].max())
        wanted = set(last.sort("tvl_now", descending=True)["pool_id"].head(200).to_list()) | \
                 set(last.sort("apy_now", descending=True)["pool_id"].head(200).to_list())
    daily = pl.scan_parquet(data / "pool_daily.parquet").filter(pl.col("pool_id").is_in(list(wanted)))
    if not scored:
        daily = daily.filter(pl.col("date") < holdout_start)
    daily = daily.collect().sort("pool_id", "date")
    dec = panel.select("pool_id", "decision_date", "apy_now", "reward_share", "tvl_now", "rank_apy", "y_yield", "y_collapse")
    if pred is not None:
        dec = dec.join(pred.select("pool_id", "decision_date", "yhat", "phat"), on=["pool_id", "decision_date"], how="left")
    if lists is not None:
        picks = (lists.filter(pl.col("k") == met["main_k"]).group_by("pool_id", "decision_date")
                 .agg(pl.col("approach").sort().str.join(",").alias("picked_by")))
        dec = dec.join(picks, on=["pool_id", "decision_date"], how="left")
    dec_by = {p: g.drop("pool_id") for (p,), g in dec.filter(pl.col("pool_id").is_in(list(wanted))).group_by("pool_id")}
    n_hist = 0
    for (pid,), g in daily.group_by("pool_id"):
        d0 = g["date"][0]
        rows = [[(d - d0).days, r(a, 4), r(b, 4), r(c, 4), r(v, 4)]
                for d, a, b, c, v in zip(g["date"], g["apy"], g["apy_base"], g["apy_reward"], g["tvl_usd"])]
        body = {"d0": d0.isoformat(), "rows": rows}
        if pid in dec_by:
            body["decisions"] = columnar(dec_by[pid].sort("decision_date"))
        write(out / "history" / f"{pid}.json", body)
        n_hist += 1

    index = {
        "source": source, "label": s["label"], "has_validation": sel is not None, "has_holdout": scored,
        "holdout_start": holdout_start.isoformat(), "validation_start": cfg["split"]["validation_start"].isoformat(),
        "visible_until": None if scored else (holdout_start - dt.timedelta(days=1)).isoformat(),
        "main_k": cfg["decision"]["main_k"], "k_values": cfg["decision"]["k_values"],
        "lambda_grid": cfg["model"]["lambda_grid"], "manifest": manifest,
        "config": {"motifs": cfg["motifs"], "model": {k: v for k, v in cfg["model"].items() if k != "lambda_grid"},
                   "cleaning": cfg["cleaning"], "min_tvl_usd": cfg["decision"]["min_tvl_usd"],
                   "horizon_days": cfg["decision"]["horizon_days"]},
        "stamp": met["STAMP"] if scored else None, "histories": n_hist,
        "exported_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    }
    write(out / "index.json", index)
    print(f"{source}: {len(months)} months, {pools.height} pools, {n_hist} histories, holdout scored: {scored}")
    return index


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--all-histories", action="store_true", help="export every pool's daily history (large)")
    args = ap.parse_args()
    cfg = config.load()
    found = [s for s in SOURCES if export(s, args.all_histories, cfg)]
    write(OUT / "sources.json", found)
    print(f"sources: {found} -> {OUT}")


if __name__ == "__main__":
    main()
