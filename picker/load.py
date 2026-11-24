"""Validate a frame against its contract in contracts/<name>.json.

A contract fixes the exact column set, each column's type, and the key. A frame with a missing or an
extra column, a wrong type, a null in a non-nullable column, or a duplicate key is rejected. This is
what lets the workstreams build in parallel without silent schema drift.

    from picker import load
    load.validate(df, "pool_daily")
"""
from __future__ import annotations

import json
from functools import cache

import polars as pl

from . import config

CONTRACTS = config.ROOT / "contracts"


class ContractError(ValueError):
    pass


@cache
def contract(name: str) -> dict:
    return json.loads((CONTRACTS / f"{name}.json").read_text())


def _type_ok(dtype: pl.DataType, want: str) -> bool:
    if dtype == pl.Null:  # an all-null column (e.g. pool_meta in a sample) carries no type yet
        return True
    if want == "string":
        return dtype in (pl.String, pl.Categorical) or isinstance(dtype, pl.Enum)
    if want == "float64":
        return dtype == pl.Float64
    if want == "int":
        return dtype.is_integer()
    if want == "bool":
        return dtype == pl.Boolean
    if want == "date":
        return dtype == pl.Date
    if want == "list[string]":
        return isinstance(dtype, pl.List) and dtype.inner in (pl.String, pl.Null)
    raise ContractError(f"contract uses unknown type {want!r}")


def validate(df: pl.DataFrame, name: str) -> pl.DataFrame:
    """Return df unchanged if it meets the contract, else raise ContractError listing every problem."""
    c = contract(name)
    want = {col["name"]: col for col in c["columns"]}
    problems = []
    missing = [n for n in want if n not in df.columns]
    extra = [n for n in df.columns if n not in want]
    if missing:
        problems.append(f"missing columns {missing}")
    if extra:
        problems.append(f"extra columns {extra}")
    for n, spec in want.items():
        if n not in df.columns:
            continue
        if not _type_ok(df.schema[n], spec["type"]):
            problems.append(f"{n}: type {df.schema[n]}, contract says {spec['type']}")
        if not spec["nullable"] and df[n].null_count():
            problems.append(f"{n}: {df[n].null_count()} nulls in a non-nullable column")
    key = c["key"]
    if not missing and df.select(key).is_duplicated().any():
        problems.append(f"duplicate key {key}")
    if problems:
        raise ContractError(f"{name} breaks its contract: " + "; ".join(problems))
    return df
