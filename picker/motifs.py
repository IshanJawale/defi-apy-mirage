"""Trajectory motifs: cluster every pool's last 30 days into a vocabulary of shapes.

A motif vector for (pool, end date e) has 60 numbers built from the 31 days before e (never e itself):
  - 30 days of log(1 + APY/100), standardised within the window
  - 30 daily changes in log TVL, standardised within the window
Gaps of up to ffill_max_gap_days are carried forward; a window with a longer gap gets no vector.

Two codebooks are fitted, each only on windows that end before its cutoff:
  _val  cutoff = validation_start (used for model selection on 2024)
  _ho   cutoff = holdout_start    (used for the final model and the holdout months)
Cluster ids from different codebooks are not comparable, so the panel carries both pairs and the
model uses the pair that matches the phase.

Algorithm: e-means (Meta FAIR, faiss>=1.16, `faiss.contrib.e_means.NumpyEmeans`). If that import
fails (for example faiss 1.16 has no wheel for macOS < 15), we fall back to faiss's Lloyd k-means,
then to scikit-learn, and record which one ran.
"""
from __future__ import annotations

import datetime as dt
import json
import time

import numpy as np
import polars as pl

from . import config

W = 30


def _calendar(daily: pl.DataFrame, cfg: dict) -> dict[str, tuple[np.datetime64, np.ndarray, np.ndarray]]:
    """Per pool: (first date, log1p(apy/100) per day, log tvl per day), daily grid, short gaps filled."""
    lim = cfg["cleaning"]["ffill_max_gap_days"]
    out = {}
    for (pool_id,), g in daily.select("pool_id", "date", "apy", "tvl_usd").group_by("pool_id"):
        g = g.sort("date")
        d0, d1 = g["date"][0], g["date"][-1]
        n = (d1 - d0).days + 1
        idx = (g["date"] - d0).dt.total_days().to_numpy()
        apy = np.full(n, np.nan)
        tvl = np.full(n, np.nan)
        apy[idx] = np.log1p(np.clip(g["apy"].to_numpy(), 0, None) / 100.0)
        tvl[idx] = np.log(g["tvl_usd"].to_numpy())
        for arr in (apy, tvl):  # forward fill gaps of at most `lim` days
            last, run = np.nan, 0
            for i in range(n):
                if np.isnan(arr[i]):
                    run += 1
                    if run <= lim:
                        arr[i] = last
                else:
                    last, run = arr[i], 0
        out[pool_id] = (np.datetime64(d0, "D"), apy, tvl)
    return out


def _zs(m: np.ndarray) -> np.ndarray:
    mu = m.mean(axis=1, keepdims=True)
    sd = m.std(axis=1, keepdims=True)
    return np.where(sd > 1e-9, (m - mu) / np.where(sd > 1e-9, sd, 1.0), 0.0)


def _vectors(apy: np.ndarray, tvl: np.ndarray, ends: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Vectors for windows ending just before each index in `ends`. Returns (vectors, ok mask)."""
    ends = ends[(ends >= W + 1) & (ends <= len(apy))]
    if len(ends) == 0:
        return np.empty((0, 2 * W), np.float32), ends
    a = np.stack([apy[e - W:e] for e in ends])
    tv = np.stack([np.diff(tvl[e - W - 1:e]) for e in ends])
    ok = ~(np.isnan(a).any(axis=1) | np.isnan(tv).any(axis=1))
    x = np.hstack([_zs(a[ok]), _zs(tv[ok])]).astype(np.float32)
    return x, ends[ok]


def training_windows(cal: dict, cutoff: dt.date, stride: int) -> np.ndarray:
    """Every stride-th window whose 31 days all fall before `cutoff`: the codebook's training set."""
    cut = np.datetime64(cutoff, "D")
    train = []
    for _, (d0, apy, tvl) in sorted(cal.items()):
        last_end = min(len(apy), int((cut - d0).astype(int)))  # window must end before the cutoff
        ends = np.arange(W + 1, last_end + 1, stride)
        x, _ = _vectors(apy, tvl, ends)
        if len(x):
            train.append(x)
    return np.vstack(train) if train else np.empty((0, 2 * W), np.float32)


def _fit(x: np.ndarray, k: int, nepochs: int, seed: int) -> tuple[np.ndarray, str]:
    try:
        from faiss.contrib.e_means import NumpyEmeans
        centroids, _ = NumpyEmeans(x.shape[1], k, nepochs=nepochs, seed=seed).train(np.ascontiguousarray(x))
        return np.ascontiguousarray(centroids, dtype=np.float32), "e-means (faiss.contrib.e_means.NumpyEmeans)"
    except ImportError:
        pass
    try:
        import faiss
        km = faiss.Kmeans(x.shape[1], k, niter=25, seed=seed, max_points_per_centroid=10**9)
        km.train(np.ascontiguousarray(x))
        return km.centroids.astype(np.float32), "k-means, Lloyd (faiss) - e-means unavailable"
    except ImportError:
        from sklearn.cluster import KMeans
        km = KMeans(k, n_init=1, random_state=seed).fit(x)
        return km.cluster_centers_.astype(np.float32), "k-means, Lloyd (scikit-learn) - faiss unavailable"


def _assign(x: np.ndarray, c: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    ids = np.empty(len(x), np.int64)
    dist = np.empty(len(x), np.float32)
    cc = (c ** 2).sum(1)
    for s in range(0, len(x), 200_000):
        xb = x[s:s + 200_000]
        d2 = (xb ** 2).sum(1, keepdims=True) - 2 * xb @ c.T + cc
        ids[s:s + len(xb)] = d2.argmin(1)
        dist[s:s + len(xb)] = np.sqrt(np.maximum(d2.min(1), 0))
    return ids, dist


def build(cfg: dict, source: str) -> pl.DataFrame:
    from .panel import clean, load_frozen

    m = cfg["motifs"]
    daily, _, _ = load_frozen(cfg, source)
    daily = clean(daily, cfg)
    panel = pl.read_parquet(config.work_dir(cfg, source) / "panel.parquet").select("pool_id", "decision_date")
    cal = _calendar(daily, cfg)
    rng = np.random.default_rng(m["seed"])
    info = {}
    result = panel
    for tag, cutoff in (("val", cfg["split"]["validation_start"]), ("ho", cfg["split"]["holdout_start"])):
        x = training_windows(cal, cutoff, m["stride_days"])
        if len(x) > m["max_fit_rows"]:
            x = x[rng.choice(len(x), m["max_fit_rows"], replace=False)]
        t0 = time.perf_counter()
        centroids, algo = _fit(x, m["k"], m["nepochs"], m["seed"])
        secs = time.perf_counter() - t0
        np.save(config.work_dir(cfg, source) / f"motif_centroids_{tag}.npy", centroids)
        info[tag] = {"cutoff": str(cutoff), "fit_rows": int(len(x)), "algorithm": algo, "fit_seconds": round(secs, 2)}
        print(f"  motifs[{tag}]: {algo}, {len(x)} windows before {cutoff}, {secs:.1f}s")

        recs = {"pool_id": [], "decision_date": [], f"motif_id_{tag}": [], f"motif_dist_{tag}": []}
        for (pool_id,), g in panel.group_by("pool_id"):
            if pool_id not in cal:
                continue
            d0, apy, tvl = cal[pool_id]
            ts = g["decision_date"].to_numpy().astype("datetime64[D]")
            ends = (ts - d0).astype(int)  # vector uses days strictly before t
            xv, ok_ends = _vectors(apy, tvl, ends)
            if not len(xv):
                continue
            ids, dist = _assign(xv, centroids)
            recs["pool_id"] += [pool_id] * len(ok_ends)
            recs["decision_date"] += [(d0 + np.timedelta64(int(e), "D")).item() for e in ok_ends]
            recs[f"motif_id_{tag}"] += ids.tolist()
            recs[f"motif_dist_{tag}"] += dist.tolist()
        part = pl.DataFrame(recs, schema={"pool_id": pl.String, "decision_date": pl.Date,
                                          f"motif_id_{tag}": pl.Int64, f"motif_dist_{tag}": pl.Float64})
        result = result.join(part, on=["pool_id", "decision_date"], how="left")
        _profile(cfg, source, part, tag, cutoff)
    out = config.work_dir(cfg, source)
    result = result.sort("decision_date", "pool_id")
    result.write_parquet(out / "motifs.parquet")
    (out / "motifs_info.json").write_text(config.stable_json(info))
    return result


def _profile(cfg: dict, source: str, assigned: pl.DataFrame, tag: str, cutoff: dt.date) -> None:
    """Describe each motif by what followed it, on training rows only: decision dates whose 30-day
    outcome window closed before this codebook's cutoff. Written to motif_profile_<tag>.csv."""
    h = dt.timedelta(days=cfg["decision"]["horizon_days"])
    out = (
        pl.read_parquet(config.work_dir(cfg, source) / "panel.parquet")
        .select("pool_id", "decision_date", "y_yield", "y_collapse")
        .filter((pl.col("decision_date") + h) <= cutoff).drop_nulls("y_yield")
        .join(assigned, on=["pool_id", "decision_date"])
        .group_by(pl.col(f"motif_id_{tag}").alias("motif_id"))
        .agg(pl.len().alias("rows"), pl.col("y_collapse").cast(pl.Float64).mean().alias("collapse_rate"),
             pl.col("y_yield").median().alias("median_yield"), pl.col("y_yield").mean().alias("mean_yield"),
             pl.col(f"motif_dist_{tag}").median().alias("median_dist"))
        .sort("motif_id")
    )
    out.write_csv(config.work_dir(cfg, source) / f"motif_profile_{tag}.csv")


def benchmark(cfg: dict, source: str) -> dict:
    """Optional: e-means vs Lloyd k-means on the real holdout-codebook training windows."""
    import faiss
    from faiss.contrib.e_means import NumpyEmeans
    from .panel import clean, load_frozen

    m = cfg["motifs"]
    daily, _, _ = load_frozen(cfg, source)
    cal = _calendar(clean(daily, cfg), cfg)
    cut = np.datetime64(cfg["split"]["holdout_start"], "D")
    xs = [_vectors(a, tv, np.arange(W + 1, min(len(a), int((cut - d0).astype(int))) + 1, m["stride_days"]))[0]
          for _, (d0, a, tv) in sorted(cal.items())]
    x = np.vstack([v for v in xs if len(v)])
    rng = np.random.default_rng(0)
    test = x[rng.choice(len(x), min(50_000, len(x)), replace=False)]

    def mse(c):
        return float(_assign(test, c)[1].astype(np.float64).__pow__(2).mean())

    t0 = time.perf_counter(); km = faiss.Kmeans(x.shape[1], m["k"], niter=25, seed=1, max_points_per_centroid=10**9); km.train(x); tl = time.perf_counter() - t0
    t0 = time.perf_counter(); ce, _ = NumpyEmeans(x.shape[1], m["k"], nepochs=m["nepochs"], seed=1).train(x); te = time.perf_counter() - t0
    res = {"rows": int(len(x)), "lloyd_25_iter": {"seconds": round(tl, 2), "test_mse": mse(km.centroids)},
           "e_means": {"epochs": m["nepochs"], "seconds": round(te, 2), "test_mse": mse(np.asarray(ce, np.float32))}}
    (config.work_dir(cfg, source) / "motif_benchmark.json").write_text(config.stable_json(res))
    return res
