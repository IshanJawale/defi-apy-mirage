"""Hand-built cases: each outcome definition gives the value the definition implies."""
import datetime as dt

import polars as pl
import pytest

from picker import panel

T = dt.date(2024, 3, 1)
SNAP = dt.date(2024, 6, 1)


def _pool(pool_id, history_apy, window, tvl=10e6):
    """60 days of history before T at `history_apy`, then `window` = {day: (apy, tvl)} from T."""
    rows = [(pool_id, T - dt.timedelta(days=i), tvl, history_apy) for i in range(1, 61)]
    rows += [(pool_id, T + dt.timedelta(days=d), tv, a) for d, (a, tv) in window.items()]
    return rows


def _run(cfg, rows):
    daily = pl.DataFrame(rows, schema=["pool_id", "date", "tvl_usd", "apy"], orient="row").with_columns(
        pl.col("apy").alias("apy_base"), pl.lit(None, dtype=pl.Float64).alias("apy_reward"))
    daily = panel.clean(daily, cfg)
    spans = daily.group_by("pool_id").agg(pl.col("date").min().alias("first_seen"), pl.col("date").max().alias("last_seen"))
    meta = spans.with_columns(pl.lit("eth").alias("chain"), pl.lit("p").alias("project"),
                              pl.lit(False).alias("stablecoin"), pl.lit("single").alias("exposure"))
    feats = panel.features_at(daily, meta, T, cfg)
    return panel.outcomes_at(daily, meta, feats, T, SNAP, cfg).sort("pool_id")


def _get(out, pool_id):
    return out.filter(pl.col("pool_id") == pool_id).row(0, named=True)


@pytest.fixture(scope="module")
def out(cfg):
    rows = []
    rows += _pool("a_dies_day10", 10, {d: (10.0, 10e6) for d in range(10)})
    rows += _pool("b_gap2", 6, {d: (6.0, 10e6) for d in range(60) if d not in (5, 6)})
    rows += _pool("c_gap5", 6, {d: (6.0, 10e6) for d in range(60) if d not in (5, 6, 7, 8, 9)})
    rows += _pool("d_dip_recover", 5, {d: (5.0, 4e6 if d == 3 else 10e6) for d in range(92)})
    rows += _pool("e_alive_to_snapshot", 4, {d: (4.0, 10e6) for d in range((SNAP - T).days + 1)})
    return _run(cfg, rows)


def test_pool_that_dies_on_day_10(out):
    r = _get(out, "a_dies_day10")
    assert r["y_yield"] == pytest.approx(10 * 10 / 30)
    assert r["y_collapse"] and r["died_in_window"]


def test_two_day_gap_is_carried_forward(out):
    r = _get(out, "b_gap2")
    assert r["y_yield"] == pytest.approx(6.0)
    assert r["long_gap_days"] == 0 and not r["y_collapse"]


def test_five_day_gap_counts_two_days_as_zero(out):
    r = _get(out, "c_gap5")
    assert r["y_yield"] == pytest.approx(6.0 * 28 / 30)
    assert r["long_gap_days"] == 2 and not r["y_collapse"]


def test_dip_below_half_then_recovery(out):
    r = _get(out, "d_dip_recover")
    assert r["y_collapse"], "falling to 40% of TVL at t is a collapse even if it recovers"
    assert not r["y_collapse_end"], "the end-of-window variant does not count a recovered dip"


def test_pool_alive_to_snapshot_has_not_died(out):
    r = _get(out, "e_alive_to_snapshot")
    assert not r["died_in_window"] and not r["y_collapse"]
    assert r["y_yield"] == pytest.approx(4.0)
