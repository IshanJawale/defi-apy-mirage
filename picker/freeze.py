"""Compact raw API JSON into the two contract files and a manifest.

    python -m picker.freeze                  # data/raw      -> data/frozen     (real data, submitted)
    python -m picker.freeze --synthetic      # data/synthetic/raw -> data/synthetic (test data)

Outputs
  pool_daily.parquet  pool_id, date (UTC), tvl_usd, apy, apy_base, apy_reward
  pool_meta.parquet   pool_id + static descriptors (allow-list) + first_seen, last_seen, n_points
  MANIFEST.json       fetch time, source URL, row counts, SHA-256 of each file, survivorship count

DefiLlama stamps most daily points around 23:00 UTC, a few at other hours, so several points can
share a UTC date. We keep the last point of each UTC date.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
from pathlib import Path

import polars as pl

from . import config, load

DAILY_SCHEMA = {
    "pool_id": pl.String,
    "date": pl.Date,
    "tvl_usd": pl.Float64,
    "apy": pl.Float64,
    "apy_base": pl.Float64,
    "apy_reward": pl.Float64,
}


def _chart_frame(pool_id: str, body: dict) -> pl.DataFrame | None:
    rows = body.get("data") or []
    if not rows:
        return None
    df = pl.DataFrame(
        {
            "ts": [r.get("timestamp") for r in rows],
            "tvl_usd": [r.get("tvlUsd") for r in rows],
            "apy": [r.get("apy") for r in rows],
            "apy_base": [r.get("apyBase") for r in rows],
            "apy_reward": [r.get("apyReward") for r in rows],
        },
        schema={"ts": pl.String, "tvl_usd": pl.Float64, "apy": pl.Float64, "apy_base": pl.Float64, "apy_reward": pl.Float64},
        strict=False,
    )
    df = (
        df.with_columns(pl.col("ts").str.to_datetime(time_zone="UTC", strict=False))
        .drop_nulls("ts")
        .with_columns(
            pl.coalesce("apy", pl.col("apy_base").fill_null(0) + pl.col("apy_reward").fill_null(0)).alias("apy"),
            pl.col("ts").dt.date().alias("date"),
            pl.lit(pool_id).alias("pool_id"),
        )
        .filter(pl.col("tvl_usd").is_not_null() & (pl.col("tvl_usd") > 0) & pl.col("apy").is_not_null())
        .sort("ts")
        .group_by("pool_id", "date", maintain_order=True)
        .last()
        .select(list(DAILY_SCHEMA))
        .cast(DAILY_SCHEMA)
    )
    return df if df.height else None


def freeze(cfg: dict, synthetic: bool = False) -> Path:
    if synthetic:
        raw = config.ROOT / cfg["paths"]["synthetic"] / "raw"
        out = config.ROOT / cfg["paths"]["synthetic"]
    else:
        raw = config.ROOT / cfg["paths"]["raw"]
        out = config.ROOT / cfg["paths"]["frozen"]
    out.mkdir(parents=True, exist_ok=True)

    pools_body = json.loads((raw / "pools.json").read_text())
    fetched_at = pools_body.get("_fetched_at") or dt.datetime.now(dt.timezone.utc).isoformat()
    snapshot_date = dt.datetime.fromisoformat(fetched_at.replace("Z", "+00:00")).date()

    frames = []
    chart_files = sorted((raw / "charts").glob("*.json"))
    for i, path in enumerate(chart_files, 1):
        df = _chart_frame(path.stem, json.loads(path.read_text()))
        if df is not None:
            frames.append(df)
        if i % 1000 == 0:
            print(f"  parsed {i}/{len(chart_files)} charts")
    daily = pl.concat(frames) if frames else pl.DataFrame(schema=DAILY_SCHEMA)
    daily = daily.sort("pool_id", "date")

    allow = cfg["meta_allow_list"]
    meta_rows = [{k: p.get(k) for k in allow} for p in pools_body["data"]]
    meta = pl.DataFrame(meta_rows, infer_schema_length=None).rename({"pool": "pool_id", "ilRisk": "il_risk",
                                                                      "underlyingTokens": "underlying_tokens",
                                                                      "poolMeta": "pool_meta"})
    meta = meta.with_columns(
        pl.col("stablecoin").cast(pl.Boolean).fill_null(False),
        pl.col("exposure").cast(pl.String).fill_null("unknown"),
        pl.col("chain").cast(pl.String).fill_null("unknown"),
        pl.col("project").cast(pl.String).fill_null("unknown"),
    )
    spans = daily.group_by("pool_id").agg(
        pl.col("date").min().alias("first_seen"), pl.col("date").max().alias("last_seen"), pl.len().alias("n_points")
    )
    meta = meta.join(spans, on="pool_id", how="inner").sort("pool_id")
    daily = daily.join(meta.select("pool_id"), on="pool_id", how="semi")

    load.validate(daily, "pool_daily")
    load.validate(meta, "pool_meta")
    daily_path, meta_path = out / "pool_daily.parquet", out / "pool_meta.parquet"
    daily.write_parquet(daily_path, statistics=True)
    meta.write_parquet(meta_path, statistics=True)

    grace = cfg["cleaning"]["end_grace_days"]
    ended = meta.filter(pl.col("last_seen") < snapshot_date - dt.timedelta(days=grace)).height
    manifest = {
        "data_source": "SYNTHETIC - not real data" if synthetic else "DefiLlama yields API",
        "source_url": pools_body.get("_source_url", cfg["fetch"]["base_url"]),
        "fetched_at": fetched_at,
        "snapshot_date": snapshot_date.isoformat(),
        "pools_listed": len(pools_body["data"]),
        "charts_on_disk": len(chart_files),
        "pools_with_history": meta.height,
        "daily_rows": daily.height,
        "first_date": str(daily["date"].min()),
        "last_date": str(daily["date"].max()),
        "pools_whose_history_ended": ended,
        "files": {
            "pool_daily.parquet": config.sha256_file(daily_path),
            "pool_meta.parquet": config.sha256_file(meta_path),
        },
    }
    (out / "MANIFEST.json").write_text(config.stable_json(manifest))
    print(config.stable_json(manifest))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--synthetic", action="store_true")
    ap.add_argument("--config", default=None)
    args = ap.parse_args()
    freeze(config.load(args.config), synthetic=args.synthetic)


if __name__ == "__main__":
    main()
