"""Guards the brief asks to be proved, not promised:
  - no 2025-2026 decision date reaches any training or validation fold, and every fold is purged;
  - the holdout motif codebook is fitted only on data dated before 1 Jan 2025;
  - no column outside the feature allow-list can reach a model.
"""
import datetime as dt

import numpy as np
import polars as pl
import pytest

from picker import config, evaluate, model, motifs, panel


def test_no_holdout_date_in_any_fold(cfg, synthetic_frozen, monkeypatch):
    panel.build(cfg, "synthetic")
    seen = []
    real_gbm, real_lin = model.fit_predict_gbm, model.fit_predict_linear

    def spy_gbm(c, train, test, *a, **k):
        seen.append((train["decision_date"], test["decision_date"]))
        return real_gbm(c, train, test, *a, **k)

    def spy_lin(c, train, test):
        seen.append((train["decision_date"], test["decision_date"]))
        return real_lin(c, train, test)

    monkeypatch.setattr(model, "fit_predict_gbm", spy_gbm)
    monkeypatch.setattr(model, "fit_predict_linear", spy_lin)
    model.select(cfg, "synthetic")

    h0 = cfg["split"]["holdout_start"]
    horizon = dt.timedelta(days=cfg["decision"]["horizon_days"])
    assert seen, "model selection trained nothing"
    for train_dates, test_dates in seen:
        assert train_dates.max() < h0 and test_dates.max() < h0, "a holdout date reached model selection"
        assert train_dates.max() + horizon <= test_dates.min(), "a training window overlaps the validation months"


def test_check_fold_catches_a_leak(cfg):
    h0 = cfg["split"]["holdout_start"]
    train = pl.DataFrame({"decision_date": [dt.date(2024, 3, 1)]})
    test = pl.DataFrame({"decision_date": [h0]})
    with pytest.raises(AssertionError, match="holdout date"):
        model.check_fold(cfg, train, test, dt.date(2024, 4, 1))
    with pytest.raises(AssertionError, match="purge"):
        model.check_fold(cfg, train, pl.DataFrame({"decision_date": [dt.date(2024, 3, 1)]}), dt.date(2024, 3, 15))


def _calendar(cfg, daily):
    return motifs._calendar(panel.clean(daily, cfg), cfg)


def test_holdout_codebook_sees_nothing_after_cutoff(cfg, synthetic_frozen):
    daily, _, _ = panel.load_frozen(cfg, "synthetic")
    cut, stride = cfg["split"]["holdout_start"], cfg["motifs"]["stride_days"]
    before = motifs.training_windows(_calendar(cfg, daily), cut, stride)
    assert len(before) > 0

    rng = np.random.default_rng(1)
    n = daily.height
    future = pl.col("date") >= cut
    scrambled = daily.with_columns(
        pl.when(future).then(pl.Series(rng.uniform(0, 900, n))).otherwise(pl.col("apy")).alias("apy"),
        pl.when(future).then(pl.Series(rng.uniform(1, 1e10, n))).otherwise(pl.col("tvl_usd")).alias("tvl_usd"),
    ).filter(~(future & pl.Series(rng.random(n) < 0.3)))
    after = motifs.training_windows(_calendar(cfg, scrambled), cut, stride)
    assert np.array_equal(before, after), "data on/after the cutoff changed the codebook's training windows"

    # the test can fail: scrambling data just before the cutoff does change the windows
    past = (pl.col("date") >= cut - dt.timedelta(days=10)) & (pl.col("date") < cut)
    touched = daily.with_columns(pl.when(past).then(pl.col("apy") * 2 + 1).otherwise(pl.col("apy")).alias("apy"))
    assert not np.array_equal(before, motifs.training_windows(_calendar(cfg, touched), cut, stride))


def test_only_allow_listed_features_reach_a_model(cfg, synthetic_frozen):
    allow = set(cfg["feature_allow_list"])
    assert not {c for c in allow if c.startswith("y_") or c in ("eligible", "pool_id", "decision_date")}
    for with_m in (True, False):
        assert set(model.feature_list(cfg, with_m)) <= allow
    assert set(model.LINEAR_NUMERIC) | {"chain", "exposure"} <= allow
    with pytest.raises(ValueError, match="outside feature_allow_list"):
        model.check_allowed(cfg, ["apy_now", "y_yield"])

    p = pl.read_parquet(panel.build(cfg, "synthetic")).with_columns(
        pl.lit(None, dtype=pl.Int64).alias("motif_id"), pl.lit(None, dtype=pl.Float64).alias("motif_dist"))
    feats = model.feature_list(cfg, True)
    x = model.Encoder(feats, cfg["categorical_features"]).fit(p).transform(p)
    assert x.shape == (p.height, len(feats)), "the feature matrix has columns beyond the allow-listed features"


def test_no_cap_variant(cfg):
    v = evaluate.variant_config(cfg, "no_apy_cap")
    assert v["cleaning"]["apy_cap"] is None and cfg["cleaning"]["apy_cap"] == 1000.0
    assert v["paths"]["work"] != cfg["paths"]["work"]
    assert evaluate.variant_reports(cfg, "synthetic", "no_apy_cap").parent.parent == config.reports_dir(cfg, "synthetic")
    d = pl.DataFrame({"apy": [5.0, 5000.0], "apy_base": [5.0, 4000.0], "apy_reward": [None, 1000.0]})
    capped, raw = panel.clean(d, cfg), panel.clean(d, v)
    assert capped["apy"].to_list() == [5.0, 1000.0] and capped["capped"].to_list() == [False, True]
    assert raw["apy"].to_list() == [5.0, 5000.0] and not raw["capped"].any()
