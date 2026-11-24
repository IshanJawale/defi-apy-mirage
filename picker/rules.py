"""Simple rules and the diversification step. Each returns rows in the shortlists contract:
decision_date, approach, k, rank, pool_id, score. Ties break on pool_id so results are deterministic.
"""
from __future__ import annotations

import polars as pl

SCHEMA = {"decision_date": pl.Date, "approach": pl.String, "k": pl.Int64, "rank": pl.Int64,
          "pool_id": pl.String, "score": pl.Float64}


def top_k(panel: pl.DataFrame, score: pl.Expr, approach: str, k: int, where: pl.Expr | None = None) -> pl.DataFrame:
    df = panel if where is None else panel.filter(where)
    return (
        df.with_columns(score.alias("score"))
        .sort(["decision_date", "score", "pool_id"], descending=[False, True, False])
        .group_by("decision_date", maintain_order=True).head(k)
        .with_columns(pl.int_range(1, pl.len() + 1).over("decision_date").alias("rank"),
                      pl.lit(approach).alias("approach"), pl.lit(k).alias("k"))
        .select(list(SCHEMA)).cast(SCHEMA)
    )


def simple_rules(panel: pl.DataFrame, k: int, cfg: dict) -> pl.DataFrame:
    """A: headline APY. R1: largest TVL. R2: base APY among pools with TVL >= r2_min_tvl_usd."""
    return pl.concat([
        top_k(panel, pl.col("apy_now"), "A", k),
        top_k(panel, pl.col("tvl_now"), "R1", k),
        top_k(panel, pl.col("apy_base_now").fill_null(0.0), "R2", k,
              where=pl.col("tvl_now") >= cfg["rules"]["r2_min_tvl_usd"]),
    ])


def diversified(scored: pl.DataFrame, approach: str, k: int, cfg: dict) -> pl.DataFrame:
    """Greedy: walk pools in score order, skip a pool once its project or chain is at its cap."""
    cap_p, cap_c = cfg["diversify"]["max_per_project"], cfg["diversify"]["max_per_chain"]
    rows = []
    for (t,), g in scored.sort("decision_date").group_by("decision_date", maintain_order=True):
        per_p, per_c, picked = {}, {}, 0
        for r in g.sort(["score", "pool_id"], descending=[True, False]).iter_rows(named=True):
            if per_p.get(r["project"], 0) >= cap_p or per_c.get(r["chain"], 0) >= cap_c:
                continue
            per_p[r["project"]] = per_p.get(r["project"], 0) + 1
            per_c[r["chain"]] = per_c.get(r["chain"], 0) + 1
            picked += 1
            rows.append((t, approach, k, picked, r["pool_id"], r["score"]))
            if picked == k:
                break
    return pl.DataFrame(rows, schema=SCHEMA, orient="row")
