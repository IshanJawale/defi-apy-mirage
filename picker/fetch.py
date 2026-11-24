"""Download the DefiLlama yields data.

    python -m picker.fetch pools            # today's pool list -> data/raw/pools.json
    python -m picker.fetch charts           # every pool's daily history -> data/raw/charts/<id>.json
    python -m picker.fetch charts --limit 200 --random   # a quick random sample to start work early

The free API publishes no firm rate limit, so requests are spaced out (config: requests_per_second)
and HTTP 429 / 5xx answers are retried with exponential backoff and jitter. Charts already on disk
are skipped, so an interrupted run resumes where it stopped. Failures go to data/raw/failures.csv.
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import datetime as dt
import json
import random
import time
from pathlib import Path

import httpx

from . import config


class RateLimiter:
    """Allow at most `rate` request starts per second, across all concurrent tasks."""

    def __init__(self, rate: float):
        self.interval = 1.0 / rate
        self._next = time.monotonic()
        self._lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self._lock:
            now = time.monotonic()
            if self._next > now:
                await asyncio.sleep(self._next - now)
            self._next = max(self._next, now) + self.interval


async def _get_json(client: httpx.AsyncClient, url: str, limiter: RateLimiter, retries: int) -> dict:
    delay = 2.0
    for attempt in range(retries + 1):
        await limiter.wait()
        try:
            r = await client.get(url)
            if r.status_code == 200:
                return r.json()
            if r.status_code not in (429, 500, 502, 503, 504):
                raise RuntimeError(f"HTTP {r.status_code}")
            retry_after = r.headers.get("retry-after")
            wait = float(retry_after) if retry_after and retry_after.isdigit() else delay
        except (httpx.TransportError, json.JSONDecodeError) as e:
            if attempt == retries:
                raise RuntimeError(f"{type(e).__name__}: {e}") from e
            wait = delay
        if attempt == retries:
            raise RuntimeError(f"gave up after {retries} retries")
        await asyncio.sleep(wait + random.uniform(0, 1))
        delay = min(delay * 2, 120)
    raise RuntimeError("unreachable")


def fetch_pools(cfg: dict) -> Path:
    raw = config.ROOT / cfg["paths"]["raw"]
    raw.mkdir(parents=True, exist_ok=True)
    url = cfg["fetch"]["base_url"].rstrip("/") + "/pools"
    r = httpx.get(url, timeout=cfg["fetch"]["timeout_seconds"])
    r.raise_for_status()
    body = r.json()
    body["_fetched_at"] = dt.datetime.now(dt.timezone.utc).isoformat()
    body["_source_url"] = url
    out = raw / "pools.json"
    out.write_text(json.dumps(body))
    n = len(body.get("data", []))
    print(f"wrote {out} with {n} pools")
    return out


async def _fetch_charts(cfg: dict, ids: list[str]) -> None:
    raw = config.ROOT / cfg["paths"]["raw"]
    charts = raw / "charts"
    charts.mkdir(parents=True, exist_ok=True)
    todo = [i for i in ids if not (charts / f"{i}.json").exists()]
    print(f"{len(ids)} pools, {len(ids) - len(todo)} already on disk, {len(todo)} to fetch")
    limiter = RateLimiter(cfg["fetch"]["requests_per_second"])
    base = cfg["fetch"]["base_url"].rstrip("/")
    failures: list[tuple[str, str]] = []
    done = 0
    t0 = time.monotonic()

    async with httpx.AsyncClient(timeout=cfg["fetch"]["timeout_seconds"]) as client:
        sem = asyncio.Semaphore(8)

        async def one(pool_id: str) -> None:
            nonlocal done
            async with sem:
                try:
                    body = await _get_json(client, f"{base}/chart/{pool_id}", limiter, cfg["fetch"]["max_retries"])
                    tmp = charts / f"{pool_id}.json.tmp"
                    tmp.write_text(json.dumps(body))
                    tmp.rename(charts / f"{pool_id}.json")  # atomic: a crash never leaves a half file
                except Exception as e:  # noqa: BLE001 - every failure is logged, none is silent
                    failures.append((pool_id, str(e)))
                    # written at once, so a killed run still leaves a record of what failed
                    with open(raw / "failures.csv", "a", newline="") as f:
                        csv.writer(f).writerow([dt.datetime.now(dt.timezone.utc).isoformat(), pool_id, str(e)])
                done += 1
                if done % 100 == 0:
                    rate = done / (time.monotonic() - t0)
                    left = (len(todo) - done) / rate / 60 if rate else float("nan")
                    print(f"  {done}/{len(todo)} fetched, ~{left:.0f} min left, {len(failures)} failures")

        await asyncio.gather(*(one(i) for i in todo))

    print(f"done: {len(todo) - len(failures)} fetched, {len(failures)} failed (see failures.csv)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["pools", "charts"])
    ap.add_argument("--limit", type=int, default=None, help="only this many pools (for a quick sample)")
    ap.add_argument("--random", action="store_true", help="with --limit, pick a random sample")
    ap.add_argument("--config", default=None)
    args = ap.parse_args()
    cfg = config.load(args.config)
    if args.what == "pools":
        fetch_pools(cfg)
        return
    pools_path = config.ROOT / cfg["paths"]["raw"] / "pools.json"
    if not pools_path.exists():
        raise SystemExit("run `python -m picker.fetch pools` first")
    ids = [p["pool"] for p in json.loads(pools_path.read_text())["data"]]
    if args.limit:
        ids = random.Random(0).sample(ids, min(args.limit, len(ids))) if args.random else ids[: args.limit]
    asyncio.run(_fetch_charts(cfg, ids))


if __name__ == "__main__":
    main()
