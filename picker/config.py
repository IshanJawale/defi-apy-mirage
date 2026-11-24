"""Load the YAML config and resolve paths relative to the repository root."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent


def load(path: str | Path | None = None) -> dict:
    path = Path(path) if path else ROOT / "config" / "default.yaml"
    with open(path) as f:
        cfg = yaml.safe_load(f)
    for key in ("last_decision_date",):
        cfg["decision"][key] = _as_date(cfg["decision"][key])
    for key in ("validation_start", "holdout_start"):
        cfg["split"][key] = _as_date(cfg["split"][key])
    return cfg


def _as_date(v) -> dt.date:
    return v if isinstance(v, dt.date) else dt.date.fromisoformat(str(v))


def data_dir(cfg: dict, source: str) -> Path:
    """source is 'frozen' (real data) or 'synthetic' (test data in the same format)."""
    if source not in ("frozen", "synthetic"):
        raise ValueError(f"unknown data source {source!r}")
    return ROOT / cfg["paths"][source]


def work_dir(cfg: dict, source: str) -> Path:
    p = ROOT / cfg["paths"]["work"] / source
    p.mkdir(parents=True, exist_ok=True)
    return p


def reports_dir(cfg: dict, source: str) -> Path:
    p = ROOT / cfg["paths"]["reports"] / ("synthetic" if source == "synthetic" else "")
    p.mkdir(parents=True, exist_ok=True)
    (p / "figures").mkdir(exist_ok=True)
    (p / "tables").mkdir(exist_ok=True)
    return p


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def stable_json(obj) -> str:
    return json.dumps(obj, sort_keys=True, default=str, indent=2)
