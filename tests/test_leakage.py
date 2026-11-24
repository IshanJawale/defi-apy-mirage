"""Leakage tests: nothing dated on or after the decision date may change a feature."""
import datetime as dt

import numpy as np
import polars as pl
import pytest

from picker import panel


@pytest.fixture(scope="module")
def data(cfg, synthetic_frozen):
    daily, meta, manifest = panel.load_frozen(cfg, "synthetic")
    return panel.clean(daily, cfg), meta, dt.date.fromisoformat(manifest["snapshot_date"])


@pytest.mark.parametrize("t", [dt.date(2023, 3, 1), dt.date(2024, 6, 1), dt.date(2025, 9, 1)])
def test_future_shuffle_leaves_features_identical(cfg, data, t):
    daily, meta, _ = data
    before = panel.features_at(daily, meta, t, cfg)
    assert before.height > 0

    rng = np.random.default_rng(0)
    pools = daily["pool_id"].unique().sort().to_list()
    victims = set(rng.choice(pools, size=min(50, len(pools)), replace=False).tolist())
    future = (pl.col("date") >= t) & pl.col("pool_id").is_in(list(victims))
    n = daily.height
    scrambled = daily.with_columns(
        pl.when(future).then(pl.Series(rng.uniform(0, 5000, n))).otherwise(pl.col("apy")).alias("apy"),
        pl.when(future).then(pl.Series(rng.uniform(0, 5000, n))).otherwise(pl.col("apy_base")).alias("apy_base"),
        pl.when(future).then(pl.Series(rng.uniform(0, 5000, n))).otherwise(pl.col("apy_reward")).alias("apy_reward"),
        pl.when(future).then(pl.Series(rng.uniform(1, 1e10, n))).otherwise(pl.col("tvl_usd")).alias("tvl_usd"),
    )
    # also delete a third of the victims' future rows
    drop = future & pl.Series(rng.random(n) < 0.33)
    scrambled = scrambled.filter(~drop)

    after = panel.features_at(scrambled, meta, t, cfg)
    assert before.equals(after), "a feature changed when only data on/after t changed: leakage"


def test_window_order_in_panel(cfg, synthetic_frozen):
    path = panel.build(cfg, "synthetic")
    p = pl.read_parquet(path)
    assert (p["last_date"] < p["decision_date"]).all(), "a feature point is not before t"
    has_outcome = p.filter(pl.col("outcome_first_date").is_not_null())
    assert (has_outcome["outcome_first_date"] >= has_outcome["decision_date"]).all(), "an outcome point is before t"


def test_meta_has_only_allowed_columns(cfg, synthetic_frozen):
    meta = pl.read_parquet(synthetic_frozen / "pool_meta.parquet")
    allowed = {"pool_id", "chain", "project", "symbol", "stablecoin", "exposure", "il_risk",
               "underlying_tokens", "pool_meta", "first_seen", "last_seen", "n_points"}
    leaked = set(meta.columns) - allowed
    assert not leaked, f"as-of-today snapshot fields reached pool_meta: {leaked}"
