"""Build the panel: one row per (pool, decision date t), features from before t, outcomes from after.

Timing convention (the core of the leakage defence)
  - Decision date t is 00:00 UTC on the 1st of a month.
  - Features use only daily points dated strictly before t (date < t). A point dated t-1 is stamped
    around 23:00 UTC on t-1, so it was published before the decision.
  - The holding period is the 30 daily points dated t, t+1, ..., t+29. The point dated t is the first
    APY the treasury earns. So: max(feature date) < t <= min(outcome date).

Definitions (also in DECISIONS.md)
  eligible      last point before t has TVL >= min_tvl_usd, is at most max_staleness_days old,
                and the pool's first point is at least min_history_days before t
  y_yield       mean daily APY over the 30 holding days; gaps of up to ffill_max_gap_days carry the
                last value forward; days after the pool's history has ended count as 0; longer gaps
                inside a live series count as 0 and are counted in long_gap_days
  y_collapse    TVL falls below collapse_drawdown x TVL at t at any point in the window, or the pool's
                history ends (and never resumes) before t+30
  y_good        y_yield >= that date's median y_yield across eligible pools, and not y_collapse
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

import polars as pl

from . import config, load


def load_frozen(cfg: dict, source: str) -> tuple[pl.DataFrame, pl.DataFrame, dict]:
    d = config.data_dir(cfg, source)
    manifest = json.loads((d / "MANIFEST.json").read_text())
    for name, digest in manifest["files"].items():
        if config.sha256_file(d / name) != digest:
            raise SystemExit(f"{name} does not match MANIFEST.json; the frozen data was modified")
    daily = pl.read_parquet(d / "pool_daily.parquet")
    meta = pl.read_parquet(d / "pool_meta.parquet")
    return daily, meta, manifest


def clean(daily: pl.DataFrame, cfg: dict) -> pl.DataFrame:
    cap = cfg["cleaning"]["apy_cap"]
    if cap is None:  # the no-cap sensitivity variant
        return daily.with_columns(pl.lit(False).alias("capped"))
    return daily.with_columns(
        ((pl.col("apy") > cap) | (pl.col("apy_base") > cap) | (pl.col("apy_reward") > cap)).fill_null(False).alias("capped"),
        pl.col("apy").clip(upper_bound=cap),
        pl.col("apy_base").clip(upper_bound=cap),
        pl.col("apy_reward").clip(upper_bound=cap),
    )


def decision_dates(daily: pl.DataFrame, snapshot: dt.date, cfg: dict) -> list[dt.date]:
    first = daily["date"].min()
    horizon = cfg["decision"]["horizon_days"]
    t = dt.date(first.year + (first.month // 12), first.month % 12 + 1, 1)
    out = []
    while t <= cfg["decision"]["last_decision_date"] and t + dt.timedelta(days=horizon) <= snapshot:
        out.append(t)
        t = dt.date(t.year + (t.month // 12), t.month % 12 + 1, 1)
    return out


def features_at(daily: pl.DataFrame, meta: pl.DataFrame, t: dt.date, cfg: dict) -> pl.DataFrame:
    """Features for every pool with a point in the 31 days before t. Uses only rows with date < t."""
    d = cfg["decision"]
    hist = daily.filter((pl.col("date") < t) & (pl.col("date") >= t - dt.timedelta(days=31))).sort("pool_id", "date")
    x = (pl.col("date") - pl.lit(t)).dt.total_days().cast(pl.Float64)
    w7 = pl.col("date") >= t - dt.timedelta(days=7)
    agg = hist.group_by("pool_id").agg(
        pl.col("date").last().alias("last_date"),
        pl.col("apy").last().alias("apy_now"),
        pl.col("apy_base").last().alias("apy_base_now"),
        pl.col("apy_reward").last().alias("apy_reward_now"),
        pl.col("tvl_usd").last().alias("tvl_now"),
        pl.col("apy").filter(w7).mean().alias("apy_mean_7"),
        pl.col("apy").filter(w7).std().alias("apy_sd_7"),
        pl.col("apy").filter(pl.col("date") >= t - dt.timedelta(days=30)).mean().alias("apy_mean_30"),
        pl.col("apy").filter(pl.col("date") >= t - dt.timedelta(days=30)).std().alias("apy_sd_30"),
        (((x - x.mean()) * (pl.col("apy") - pl.col("apy").mean())).sum() / ((x - x.mean()) ** 2).sum()).alias("apy_slope_30"),
        (pl.col("tvl_usd").last().log() - pl.col("tvl_usd").filter(w7).first().log()).alias("tvl_chg_7"),
        (pl.col("tvl_usd").last().log() - pl.col("tvl_usd").first().log()).alias("tvl_chg_30"),
        pl.col("capped").sum().alias("apy_capped_days"),
    )
    live = agg.filter(pl.col("last_date") >= t - dt.timedelta(days=d["max_staleness_days"]))
    proj_counts = (
        live.join(meta.select("pool_id", "project"), on="pool_id")
        .group_by("project").agg(pl.len().alias("project_pools_live"))
    )
    f = (
        agg.join(meta.select("pool_id", "chain", "project", "stablecoin", "exposure", "first_seen"), on="pool_id")
        .join(proj_counts, on="project", how="left")
        .with_columns(
            pl.lit(t).alias("decision_date"),
            (pl.lit(t) - pl.col("first_seen")).dt.total_days().alias("age_days"),
            pl.when(pl.col("apy_now") > 0).then(pl.col("apy_reward_now").fill_null(0) / pl.col("apy_now"))
            .otherwise(0.0).clip(0, 1).alias("reward_share"),
            pl.col("tvl_now").log().alias("log_tvl"),
            pl.col("apy_sd_7").fill_null(0.0), pl.col("apy_sd_30").fill_null(0.0),
            pl.col("apy_slope_30").fill_nan(0.0).fill_null(0.0),
            pl.col("tvl_chg_7").fill_null(0.0), pl.col("tvl_chg_30").fill_null(0.0),
            pl.col("project_pools_live").fill_null(0),
        )
        .with_columns(
            (
                (pl.col("tvl_now") >= d["min_tvl_usd"])
                & (pl.col("last_date") >= t - dt.timedelta(days=d["max_staleness_days"]))
                & (pl.col("first_seen") <= t - dt.timedelta(days=d["min_history_days"]))
            ).alias("eligible")
        )
    )
    elig = f.filter("eligible")
    n = max(elig.height, 1)
    elig = elig.with_columns(
        (pl.col("apy_now").rank("average") / n).alias("rank_apy"),
        (pl.col("apy_base_now").fill_null(0).rank("average") / n).alias("rank_apy_base"),
        (pl.col("tvl_now").rank("average") / n).alias("rank_tvl"),
    )
    return elig.drop("first_seen").sort("pool_id")


def outcomes_at(daily: pl.DataFrame, meta: pl.DataFrame, feats: pl.DataFrame, t: dt.date,
                snapshot: dt.date, cfg: dict) -> pl.DataFrame:
    """Outcomes for the eligible pools in `feats`. Uses only rows with t <= date < t + horizon."""
    h = cfg["decision"]["horizon_days"]
    grace = cfg["cleaning"]["end_grace_days"]
    ffill = cfg["cleaning"]["ffill_max_gap_days"]
    end = t + dt.timedelta(days=h)
    ids = feats.select("pool_id", "tvl_now", "apy_now")
    win = daily.filter((pl.col("date") >= t) & (pl.col("date") < end)).join(ids.select("pool_id"), on="pool_id", how="semi")

    days = pl.DataFrame({"day": list(range(h)), "date": [t + dt.timedelta(days=i) for i in range(h)]})
    grid = ids.select("pool_id").join(days, how="cross").join(
        win.select("pool_id", "date", "apy", "tvl_usd"), on=["pool_id", "date"], how="left")
    seed = ids.select("pool_id", pl.lit(-1).alias("day"), pl.lit(t - dt.timedelta(days=1)).alias("date"),
                      pl.col("apy_now").alias("apy"), pl.lit(None, dtype=pl.Float64).alias("tvl_usd"))
    status = meta.select("pool_id", "last_seen").with_columns(
        (pl.col("last_seen") < snapshot - dt.timedelta(days=grace)).alias("ended"))
    g = (
        pl.concat([seed, grid.select(seed.columns)], how="vertical_relaxed")
        .sort("pool_id", "day")
        .with_columns(pl.col("apy").forward_fill(limit=ffill).over("pool_id").alias("apy_ff"))
        .filter(pl.col("day") >= 0)
        .join(status, on="pool_id", how="left")
        .with_columns(
            (pl.col("ended") & (pl.col("date") > pl.col("last_seen"))).alias("dead_day"),
        )
        .with_columns(
            pl.when(pl.col("dead_day")).then(0.0).otherwise(pl.col("apy_ff")).alias("apy_eff"),
            (pl.col("apy_ff").is_null() & ~pl.col("dead_day")).alias("long_gap"),
        )
    )
    out = (
        g.group_by("pool_id").agg(
            pl.col("apy_eff").fill_null(0.0).mean().alias("y_yield"),
            pl.col("tvl_usd").min().alias("tvl_min_window"),
            pl.col("tvl_usd").drop_nulls().last().alias("tvl_end_window"),
            pl.col("long_gap").sum().alias("long_gap_days"),
            pl.col("date").filter(pl.col("apy").is_not_null()).min().alias("outcome_first_date"),
            (pl.col("ended").first() & (pl.col("last_seen").first() < pl.lit(end))).alias("died_in_window"),
        )
        .join(ids.select("pool_id", "tvl_now"), on="pool_id")
    )
    dd = cfg["outcomes"]["collapse_drawdown"]
    out = out.with_columns(
        (pl.col("died_in_window") | (pl.col("tvl_min_window") < dd * pl.col("tvl_now")).fill_null(False)).alias("y_collapse"),
        (pl.col("died_in_window") | (pl.col("tvl_end_window") < dd * pl.col("tvl_now")).fill_null(False)).alias("y_collapse_end"),
    )
    med = out["y_yield"].median()
    out = out.with_columns(((pl.col("y_yield") >= med) & ~pl.col("y_collapse")).alias("y_good"))
    return out.drop("tvl_now")


def build(cfg: dict, source: str) -> Path:
    daily, meta, manifest = load_frozen(cfg, source)
    snapshot = dt.date.fromisoformat(manifest["snapshot_date"])
    daily = clean(daily, cfg)
    rows = []
    for t in decision_dates(daily, snapshot, cfg):
        feats = features_at(daily, meta, t, cfg)
        if feats.height < cfg["decision"]["min_eligible_pools"]:
            continue
        outs = outcomes_at(daily, meta, feats, t, snapshot, cfg)
        rows.append(feats.join(outs, on="pool_id", how="left"))
        print(f"  {t}: {feats.height} eligible pools")
    panel = load.validate(pl.concat(rows, how="vertical_relaxed").sort("decision_date", "pool_id"), "panel")
    out = config.work_dir(cfg, source) / "panel.parquet"
    panel.write_parquet(out)
    print(f"panel: {panel.height} rows, {panel['decision_date'].n_unique()} decision dates -> {out}")
    return out

