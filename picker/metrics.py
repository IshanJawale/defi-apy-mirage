"""Shared scoring: how good is a shortlist, judged only by observed outcomes."""
from __future__ import annotations

import numpy as np
import polars as pl

OUTCOMES = ["y_yield", "y_collapse", "y_collapse_end", "y_good"]


def per_month(shortlists: pl.DataFrame, panel: pl.DataFrame) -> pl.DataFrame:
    """One row per (decision_date, approach, k): mean realised yield, Precision@K, collapse share."""
    j = shortlists.join(panel.select("pool_id", "decision_date", "apy_now", *OUTCOMES), on=["pool_id", "decision_date"], how="left")
    return (
        j.sort("decision_date", "approach", "k", "rank").group_by("decision_date", "approach", "k", maintain_order=True)
        .agg(
            pl.col("y_yield").mean().alias("mean_yield"),
            pl.col("apy_now").mean().alias("mean_headline"),  # what the list advertised at t (descriptive)
            (pl.col("y_good").cast(pl.Float64).sum() / pl.col("k").first()).alias("precision_at_k"),
            pl.col("y_collapse").cast(pl.Float64).mean().alias("collapse_share"),
            pl.col("y_collapse_end").cast(pl.Float64).mean().alias("collapse_share_end"),
            pl.len().alias("n_picked"),
        )
        .sort("approach", "k", "decision_date")
    )


def summary(monthly: pl.DataFrame) -> pl.DataFrame:
    return (
        monthly.sort("approach", "k", "decision_date").group_by("approach", "k", maintain_order=True)
        .agg(
            pl.len().alias("months"),
            pl.col("mean_yield").mean().alias("mean_yield"),
            pl.col("mean_headline").mean().alias("mean_headline"),
            pl.col("mean_yield").std().alias("sd_yield"),
            pl.col("precision_at_k").mean().alias("precision_at_k"),
            pl.col("collapse_share").mean().alias("collapse_share"),
            pl.col("collapse_share_end").mean().alias("collapse_share_end"),
        )
        .sort("k", "approach")
    )


def within_date_spearman(df: pl.DataFrame, pred: str, target: str = "y_yield") -> float:
    r = df.group_by("decision_date").agg(
        pl.corr(pl.col(pred).rank(), pl.col(target).rank()).alias("rho"))
    return float(r.sort("decision_date")["rho"].drop_nans().mean())


def log_loss(y: np.ndarray, p: np.ndarray) -> float:
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def bootstrap_mean_ci(x: np.ndarray, n: int, seed: int, level: float = 0.95) -> tuple[float, float]:
    rng = np.random.default_rng(seed)
    means = rng.choice(x, size=(n, len(x)), replace=True).mean(axis=1)
    lo, hi = np.quantile(means, [(1 - level) / 2, 1 - (1 - level) / 2])
    return float(lo), float(hi)


def jaccard(a: set, b: set) -> float:
    return len(a & b) / len(a | b) if (a or b) else float("nan")
