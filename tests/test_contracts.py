"""The four files meet their contracts, and the validator rejects drift."""
import polars as pl
import pytest

from picker import load, panel


def test_frozen_files_meet_contracts(synthetic_frozen):
    load.validate(pl.read_parquet(synthetic_frozen / "pool_daily.parquet"), "pool_daily")
    load.validate(pl.read_parquet(synthetic_frozen / "pool_meta.parquet"), "pool_meta")


def test_panel_meets_contract(cfg, synthetic_frozen):
    load.validate(pl.read_parquet(panel.build(cfg, "synthetic")), "panel")


@pytest.fixture()
def daily(synthetic_frozen):
    return pl.read_parquet(synthetic_frozen / "pool_daily.parquet").head(100)


def test_rejects_missing_column(daily):
    with pytest.raises(load.ContractError, match="missing columns"):
        load.validate(daily.drop("apy_base"), "pool_daily")


def test_rejects_extra_column(daily):
    with pytest.raises(load.ContractError, match="extra columns"):
        load.validate(daily.with_columns(pl.lit(1.0).alias("apyMean30d")), "pool_daily")


def test_rejects_wrong_type_and_duplicate_key(daily):
    with pytest.raises(load.ContractError, match="type"):
        load.validate(daily.with_columns(pl.col("tvl_usd").cast(pl.String)), "pool_daily")
    with pytest.raises(load.ContractError, match="duplicate key"):
        load.validate(pl.concat([daily, daily.head(1)]), "pool_daily")
