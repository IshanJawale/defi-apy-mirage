"""Shortlists follow the contract: ranks 1..k, no repeated pool, only eligible pools, caps respected."""
import polars as pl

from picker import panel, rules


def test_rule_lists_are_well_formed(cfg, synthetic_frozen):
    p = pl.read_parquet(panel.build(cfg, "synthetic"))
    lists = rules.simple_rules(p, 30, cfg)
    assert set(lists["approach"].unique()) == {"A", "R1", "R2"}
    g = lists.group_by("decision_date", "approach").agg(
        pl.col("rank").min().alias("lo"), pl.col("rank").max().alias("hi"), pl.len().alias("n"),
        pl.col("pool_id").n_unique().alias("u"))
    assert (g["lo"] == 1).all() and (g["hi"] == g["n"]).all() and (g["n"] == g["u"]).all()
    joined = lists.join(p.select("pool_id", "decision_date", "eligible", "tvl_now"), on=["pool_id", "decision_date"])
    assert joined.height == lists.height and joined["eligible"].all()
    r2 = joined.filter(pl.col("approach") == "R2")
    assert (r2["tvl_now"] >= cfg["rules"]["r2_min_tvl_usd"]).all()


def test_diversified_respects_caps(cfg, synthetic_frozen):
    p = pl.read_parquet(panel.build(cfg, "synthetic")).with_columns(pl.col("apy_now").alias("score"))
    c = rules.diversified(p, "C", 30, cfg).join(p.select("pool_id", "decision_date", "project", "chain"),
                                                on=["pool_id", "decision_date"])
    assert c.group_by("decision_date", "project").len()["len"].max() <= cfg["diversify"]["max_per_project"]
    assert c.group_by("decision_date", "chain").len()["len"].max() <= cfg["diversify"]["max_per_chain"]
