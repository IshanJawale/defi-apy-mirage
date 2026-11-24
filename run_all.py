"""Reproduce every result from the frozen data with one command. No network, no API keys.

    python run_all.py                 # real data in data/frozen
    python run_all.py --synthetic     # plumbing check on synthetic data (generated if missing)
    python run_all.py --check         # run the test suite first

Order: tests -> panel -> motifs -> validation -> (stop here if there is no lock) -> holdout -> figures.
The lock is a deliberate human step for real data: review reports/selection.json, commit, then
`python -m picker.evaluate lock`. For synthetic data, --auto-lock does it for you.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import time

from picker import config, evaluate, figures, freeze, motifs, panel, synth


def step(name, fn):
    t0 = time.perf_counter()
    print(f"\n== {name}")
    out = fn()
    print(f"   ({time.perf_counter() - t0:.1f}s)")
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--synthetic", action="store_true")
    ap.add_argument("--check", action="store_true", help="run pytest first and stop on failure")
    ap.add_argument("--auto-lock", action="store_true", help="synthetic only: lock automatically")
    args = ap.parse_args()
    cfg = config.load()
    src = "synthetic" if args.synthetic else "frozen"

    if args.check:
        r = subprocess.run([sys.executable, "-m", "pytest"], cwd=config.ROOT)
        if r.returncode:
            sys.exit("tests failed; not producing results")

    if src == "synthetic" and not (config.data_dir(cfg, src) / "MANIFEST.json").exists():
        step("generate synthetic data", lambda: synth.generate(cfg))
        step("freeze synthetic data", lambda: freeze.freeze(cfg, synthetic=True))
    if not (config.data_dir(cfg, src) / "MANIFEST.json").exists():
        sys.exit("no frozen data: run `python -m picker.fetch pools`, `python -m picker.fetch charts`, "
                 "then `python -m picker.freeze`")

    step("panel", lambda: panel.build(cfg, src))
    if cfg["motifs"]["enabled"]:
        step("motifs", lambda: motifs.build(cfg, src))
    step("validation (2024)", lambda: evaluate.validate(cfg, src))

    if not (evaluate.LOCKS / f"{src}.lock.json").exists():
        if src == "synthetic" and args.auto_lock:
            step("lock (synthetic)", lambda: evaluate.lock(cfg, src, allow_dirty=True))
        else:
            print("\nNo lock yet. Review reports/selection.json, commit, then run "
                  "`python -m picker.evaluate lock` and rerun this script.")
            return
    step("holdout", lambda: evaluate.holdout(cfg, src))
    if cfg.get("sensitivity"):
        step("sensitivity variants", lambda: evaluate.sensitivity(cfg, src))
    step("figures", lambda: figures.draw(cfg, src))
    print(f"\nDone. Results in {config.reports_dir(cfg, src)}")


if __name__ == "__main__":
    main()
