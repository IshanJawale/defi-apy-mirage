"""Generate SYNTHETIC data in the exact DefiLlama format, for tests and a smoke run.

    python -m picker.synth            # writes data/synthetic/raw/{pools.json, charts/*.json}

Nothing produced from this data is a result. Every output built from it is stamped SYNTHETIC.
The generator encodes the economics the project is about, so the pipeline has something to find:
  fee pools   - modest base APY from real activity, persistent, rarely collapse
  farm pools  - high reward APY that decays as TVL flows in; often collapse or die
  risky pools - steady but elevated APY with a hazard of sudden TVL collapse
It also reproduces the format quirks seen in the real API: ISO timestamps with a Z suffix, points at
00:00 UTC before Sep 2022 and ~23:00 after, occasional second points on the same day, short gaps,
null apyBase/apyReward, and the as-of-today snapshot fields that must be dropped.
"""
from __future__ import annotations

import datetime as dt
import json
import uuid

import numpy as np

from . import config

START = dt.date(2022, 5, 3)
SNAPSHOT = dt.date(2026, 11, 23)
CHAINS = ["Ethereum", "Arbitrum", "Base", "Solana", "BSC", "Polygon", "Optimism", "Avalanche", "Sui", "Tron"]


def _regime(day: dt.date) -> float:
    """A market-wide multiplier on yields: high in 2022, low in 2023, recovering after."""
    t = (day - START).days / 365.0
    return 1.0 + 0.5 * np.cos(2 * np.pi * t / 2.2)


def _ts(day: dt.date, rng: np.random.Generator) -> str:
    if day < dt.date(2022, 9, 5):
        return f"{day.isoformat()}T00:00:00.000Z"
    return f"{day.isoformat()}T23:0{rng.integers(0, 3)}:{rng.integers(10, 59)}.{rng.integers(100, 999)}Z"


def _pool_series(kind: str, start: dt.date, rng: np.random.Generator):
    n_days = (SNAPSHOT - start).days + 1
    days = [start + dt.timedelta(days=i) for i in range(n_days)]
    regime = np.array([_regime(d) for d in days])
    tvl0 = float(np.exp(rng.normal(16.5, 1.4)))  # median ~ $15M
    tvl = np.empty(n_days)
    base = np.empty(n_days)
    reward = np.zeros(n_days)
    end = n_days  # index where the history stops (pool died)

    if kind == "fee":
        b = rng.lognormal(np.log(4), 0.5)
        for i in range(n_days):
            b = max(0.05, b * np.exp(rng.normal(0, 0.03)))
            base[i] = b * regime[i]
        drift = rng.normal(0.0005, 0.01, n_days).cumsum()
        tvl[:] = tvl0 * np.exp(drift)
        if rng.random() < 0.08:  # rare blow-up
            c = rng.integers(30, n_days) if n_days > 60 else n_days - 1
            tvl[c:] *= 0.2
    elif kind == "farm":
        r0 = rng.lognormal(np.log(60), 0.8)
        half_life = rng.uniform(10, 60)
        b = rng.lognormal(np.log(1.5), 0.6)
        tvl_growth = np.minimum(1 + np.arange(n_days) / half_life, 8.0)
        tvl[:] = tvl0 * 0.3 * tvl_growth * np.exp(rng.normal(0, 0.05, n_days).cumsum())
        reward[:] = r0 * np.power(0.5, np.arange(n_days) / half_life) * regime
        base[:] = b * regime
        if rng.random() < 0.45:  # many farms collapse or die once rewards dry up
            c = int(min(n_days - 1, rng.integers(int(half_life * 2), int(half_life * 6) + 2)))
            tvl[c:] *= rng.uniform(0.05, 0.4)
            if rng.random() < 0.6:
                end = min(n_days, c + int(rng.integers(1, 20)))
    else:  # risky
        b = rng.lognormal(np.log(18), 0.4)
        base[:] = b * regime * np.exp(rng.normal(0, 0.08, n_days))
        reward[:] = rng.lognormal(np.log(4), 0.6) * regime
        tvl[:] = tvl0 * np.exp(rng.normal(0, 0.03, n_days).cumsum())
        hazard = rng.uniform(0.002, 0.01)
        for i in range(30, n_days):
            if rng.random() < hazard:
                tvl[i:] *= rng.uniform(0.02, 0.3)
                if rng.random() < 0.5:
                    end = min(n_days, i + int(rng.integers(1, 10)))
                break
    return days[:end], base[:end], reward[:end], tvl[:end]


def generate(cfg: dict, n_pools: int = 800, seed: int = 42) -> None:
    rng = np.random.default_rng(seed)
    out = config.ROOT / cfg["paths"]["synthetic"] / "raw"
    (out / "charts").mkdir(parents=True, exist_ok=True)
    for old in (out / "charts").glob("*.json"):
        old.unlink()
    projects = [f"proto-{i:02d}" for i in range(80)]
    pools = []
    span = (dt.date(2026, 9, 1) - START).days
    for k in range(n_pools):
        kind = rng.choice(["fee", "farm", "risky"], p=[0.45, 0.35, 0.20])
        start = START + dt.timedelta(days=int(rng.integers(0, span)) if rng.random() > 0.25 else 0)
        days, base, reward, tvl = _pool_series(kind, start, rng)
        if k == 0:  # one tiny pool that is never eligible
            tvl = tvl * 0 + 2e5
        pool_id = str(uuid.UUID(int=int(rng.integers(0, 2**63)) << 64 | k))
        stable = bool(rng.random() < (0.6 if kind == "fee" else 0.25))
        points = []
        i = 0
        while i < len(days):
            if rng.random() < 0.01:  # a gap of 1-5 days
                i += int(rng.integers(1, 6))
                continue
            apy_b, apy_r = float(base[i]), float(reward[i])
            point = {
                "timestamp": _ts(days[i], rng),
                "tvlUsd": round(float(tvl[i])),
                "apy": round(apy_b + apy_r, 5),
                "apyBase": round(apy_b, 5) if rng.random() > 0.02 else None,
                "apyReward": round(apy_r, 5) if apy_r > 0 else None,
                "il7d": None,
                "apyBase7d": None,
                "pricePerShare": None,
            }
            points.append(point)
            if rng.random() < 0.02:  # a second, earlier point on the same day
                extra = dict(point, timestamp=f"{days[i].isoformat()}T12:00:00.000Z", apy=point["apy"] * 0.9)
                points.insert(len(points) - 1, extra)
            i += 1
        if not points:
            continue
        (out / "charts" / f"{pool_id}.json").write_text(json.dumps({"status": "success", "data": points}))
        last = points[-1]
        pools.append({
            "chain": str(rng.choice(CHAINS)), "project": str(rng.choice(projects)),
            "symbol": "USDC" if stable else "ETH-X", "tvlUsd": last["tvlUsd"], "apyBase": last["apyBase"],
            "apyReward": last["apyReward"], "apy": last["apy"], "rewardTokens": None, "pool": pool_id,
            "apyPct1D": 0.0, "apyPct7D": 0.0, "apyPct30D": 0.0, "stablecoin": stable, "ilRisk": "no",
            "exposure": "single" if rng.random() < 0.7 else "multi",
            "predictions": {"predictedClass": "Stable/Up", "predictedProbability": 70, "binnedConfidence": 2},
            "poolMeta": None, "mu": 5.0, "sigma": 0.1, "count": len(points), "outlier": False,
            "underlyingTokens": ["0x0"], "il7d": None, "apyBase7d": None, "apyMean30d": last["apy"],
            "volumeUsd1d": None, "volumeUsd7d": None, "apyBaseInception": None,
            "_synthetic_kind": kind,
        })
    body = {"status": "success", "data": pools, "_synthetic": True,
            "_fetched_at": f"{SNAPSHOT.isoformat()}T06:00:00+00:00", "_source_url": "synthetic"}
    (out / "pools.json").write_text(json.dumps(body))
    print(f"wrote {len(pools)} SYNTHETIC pools to {out}")


if __name__ == "__main__":
    generate(config.load())
