"""Validation, the lock, and the one-time holdout evaluation.

    python -m picker.evaluate validate [--synthetic]   # model selection on 2024; writes selection.json
    python -m picker.evaluate lock     [--synthetic]   # freezes config + selection + data hashes
    python -m picker.evaluate holdout  [--synthetic]   # refuses without a valid lock

The lock is pre-registration: it records every choice before the holdout is scored. The holdout run
checks that the config and the frozen data still match the lock, and stamps the lock's hash on every
output, so anyone can see the result came from the locked configuration.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess

import numpy as np
import polars as pl
from scipy.stats import wilcoxon

from . import config, metrics, model, rules

LOCKS = config.ROOT / "locks"


def _git() -> dict:
    try:
        commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=config.ROOT, capture_output=True, text=True, check=True).stdout.strip()
        dirty = bool(subprocess.run(["git", "status", "--porcelain", "--", "picker", "config"], cwd=config.ROOT,
                                    capture_output=True, text=True, check=True).stdout.strip())
        return {"commit": commit, "dirty": dirty}
    except (OSError, subprocess.CalledProcessError):
        return {"commit": None, "dirty": None}


def code_hashes() -> dict[str, str]:
    """SHA-256 of every file that can change a result (figures.py only draws), line endings normalised (so a git checkout with
    autocrlf does not count as a change). Recorded in the lock: the evidence of what code was locked,
    independent of git."""
    import hashlib
    files = sorted([*(f for f in config.ROOT.glob("picker/*.py") if f.name != "figures.py"), config.ROOT / "run_all.py",
                    config.ROOT / "config" / "default.yaml", *config.ROOT.glob("contracts/*.json")])
    return {f.relative_to(config.ROOT).as_posix(): hashlib.sha256(f.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
            for f in files}


def _config_hash(cfg: dict) -> str:
    import hashlib
    return hashlib.sha256(config.stable_json(cfg).encode()).hexdigest()


def _manifest(cfg: dict, source: str) -> dict:
    return json.loads((config.data_dir(cfg, source) / "MANIFEST.json").read_text())


def validate(cfg: dict, source: str) -> dict:
    sel = model.select(cfg, source)
    sel["data_source"] = _manifest(cfg, source)["data_source"]
    path = config.reports_dir(cfg, source) / "selection.json"
    path.write_text(config.stable_json(sel))
    print(f"validation done -> {path}")
    print(f"  chosen: {sel['chosen_feature_set']}, lambda={sel['feature_sets'][sel['chosen_feature_set']]['lambda']}")
    return sel


def lock(cfg: dict, source: str, allow_dirty: bool = False) -> dict:
    sel_path = config.reports_dir(cfg, source) / "selection.json"
    if not sel_path.exists():
        raise SystemExit("run `python -m picker.evaluate validate` first")
    git = _git()
    if git["dirty"] and not allow_dirty:
        raise SystemExit("code or config has uncommitted changes; commit them before locking (or pass --allow-dirty)")
    body = {
        "locked_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "source": source,
        "config_sha256": _config_hash(cfg),
        "config": cfg,
        "selection": json.loads(sel_path.read_text()),
        "data_manifest": _manifest(cfg, source),
        "git": git,
        "code_sha256": code_hashes(),
        "allow_dirty": allow_dirty,
    }
    LOCKS.mkdir(exist_ok=True)
    path = LOCKS / f"{source}.lock.json"
    if path.exists() and source != "synthetic":
        raise SystemExit(f"{path} already exists. The holdout is used once; delete the lock only if you are "
                         "deliberately starting over, and say so in DECISIONS.md")
    path.write_text(config.stable_json(body))
    digest = config.sha256_file(path)
    (LOCKS / f"{source}.lock.sha256").write_text(digest + "\n")
    print(f"locked -> {path} (sha256 {digest[:16]}...)")
    return body


def _read_lock(cfg: dict, source: str) -> tuple[dict, str]:
    path, side = LOCKS / f"{source}.lock.json", LOCKS / f"{source}.lock.sha256"
    if not path.exists() or not side.exists():
        raise SystemExit("no lock: run validate, review reports/selection.json, then `python -m picker.evaluate lock`")
    digest = config.sha256_file(path)
    if digest != side.read_text().strip():
        raise SystemExit("lock file does not match its recorded SHA-256: it was edited after locking")
    body = json.loads(path.read_text())
    if body["config_sha256"] != _config_hash(cfg):
        raise SystemExit("config/default.yaml changed since the lock; the holdout must use the locked config")
    if body["data_manifest"]["files"] != _manifest(cfg, source)["files"]:
        raise SystemExit("frozen data changed since the lock")
    return body, digest


def _code_drift(lk: dict) -> list[str]:
    locked = lk.get("code_sha256") or {}
    now = code_hashes()
    return sorted(f for f in set(locked) | set(now) if locked.get(f) != now.get(f))


def _score(cfg: dict, source: str, lk: dict, digest: str, rep, extras: bool) -> dict:
    """Score every approach on the holdout months with the locked selection. Writes into `rep`."""
    preds = model.final_predictions(cfg, source, lk)
    panel = preds
    lists = []
    for k in cfg["decision"]["k_values"]:
        lists.append(rules.simple_rules(panel, k, cfg))
        lists.append(model.scores_to_lists(panel.with_columns(pl.col("score_B").alias("score")), "B", k, cfg))
        lists.append(model.scores_to_lists(panel.with_columns(pl.col("score_B").alias("score")), "C", k, cfg, diversify=True))
        lists.append(model.scores_to_lists(panel.with_columns(pl.col("score_B_lin").alias("score")), "B_lin", k, cfg))
    shortlists = pl.concat(lists)
    monthly = metrics.per_month(shortlists, panel)
    summ = metrics.summary(monthly)

    shortlists.write_parquet(rep / "tables" / "shortlists.parquet")
    monthly.write_csv(rep / "tables" / "monthly.csv")
    summ.write_csv(rep / "tables" / "summary.csv")

    k = cfg["decision"]["main_k"]
    b = cfg["bootstrap"]

    def gap(x, y="A"):
        wide = monthly.filter(pl.col("k") == k).pivot(on="approach", index="decision_date", values="mean_yield").sort("decision_date")
        d = (wide[x] - wide[y]).to_numpy()
        lo, hi = metrics.bootstrap_mean_ci(d, b["n"], b["seed"])
        p = float(wilcoxon(d).pvalue) if np.any(d != 0) and len(d) >= 6 else None
        by_year = (wide.with_columns((pl.col(x) - pl.col(y)).alias("d"))
                   .group_by(pl.col("decision_date").dt.year().alias("year")).agg(pl.col("d").mean()).sort("year"))
        return {"mean": float(d.mean()), "ci95": [lo, hi], "months_won": int((d > 0).sum()), "months": int(len(d)),
                "wilcoxon_p": p, "by_year": {str(r["year"]): r["d"] for r in by_year.iter_rows(named=True)},
                "per_month": {str(t): float(v) for t, v in zip(wide["decision_date"], d)}}

    # how the A and B lists differ
    comp_rows, jac, dropped = [], [], []
    feat = panel.select("pool_id", "decision_date", "reward_share", "tvl_now", "stablecoin", "chain", "apy_now",
                        "apy_base_now", "y_yield", "y_collapse")
    for (t,), g in shortlists.filter(pl.col("k") == k).sort("decision_date").group_by("decision_date", maintain_order=True):
        a = set(g.filter(pl.col("approach") == "A")["pool_id"])
        bb = set(g.filter(pl.col("approach") == "B")["pool_id"])
        jac.append({"decision_date": t, "jaccard_A_B": metrics.jaccard(a, bb)})
        out_of_a = feat.filter((pl.col("decision_date") == t) & pl.col("pool_id").is_in(list(a - bb)))
        dropped.append(out_of_a.with_columns(pl.lit("in A, not in B").alias("set")))
    for appr in ("A", "B", "C", "R2"):
        sel = shortlists.filter((pl.col("k") == k) & (pl.col("approach") == appr)).join(feat, on=["pool_id", "decision_date"])
        comp_rows.append({
            "approach": appr,
            "median_reward_share": sel["reward_share"].median(),
            "median_tvl_usd": sel["tvl_now"].median(),
            "stablecoin_share": sel["stablecoin"].cast(pl.Float64).mean(),
            "median_headline_apy": sel["apy_now"].median(),
            "top_chains": sel["chain"].value_counts().sort(["count", "chain"], descending=[True, False]).head(3)["chain"].to_list(),
        })
    jac_df = pl.DataFrame(jac).sort("decision_date")
    jac_df.write_csv(rep / "tables" / "jaccard.csv")
    dropped_df = pl.concat(dropped).sort(["decision_date", "apy_now", "pool_id"], descending=[False, True, False])
    dropped_df.write_csv(rep / "tables" / "dropped_from_A.csv")
    b_lists = shortlists.filter((pl.col("k") == k) & (pl.col("approach") == "B")).select("decision_date", "pool_id")
    added_df = (b_lists.join(shortlists.filter((pl.col("k") == k) & (pl.col("approach") == "A")).select("decision_date", "pool_id"),
                             on=["decision_date", "pool_id"], how="anti")
                .join(feat, on=["pool_id", "decision_date"]))
    added_df.sort(["decision_date", "pool_id"]).write_csv(rep / "tables" / "added_by_B.csv")

    if extras:
        # model outputs per pool and month, for the dashboard (display only)
        preds.select("pool_id", "decision_date", "yhat", "phat", "yhat_lin", "phat_lin", "score_B", "score_B_lin") \
             .write_parquet(rep / "tables" / "predictions.parquet")
        # B's top-K under every lambda in the grid. Only the locked lambda is the result; the others illustrate
        # the yield-risk dial and were never used to choose anything.
        lam_lists = []
        for lam in cfg["model"]["lambda_grid"]:
            sc = panel.with_columns((pl.col("yhat") - lam * pl.col("phat")).alias("score"))
            lam_lists.append(model.scores_to_lists(sc, "B", k, cfg).with_columns(pl.lit(float(lam)).alias("lambda")))
        lam_lists = pl.concat(lam_lists)
        lam_lists.write_parquet(rep / "tables" / "lambda_shortlists.parquet")
        lam_monthly = pl.concat([metrics.per_month(g.drop("lambda"), panel).with_columns(pl.lit(lam).alias("lambda"))
                                 for (lam,), g in lam_lists.group_by("lambda", maintain_order=True)])
        lam_monthly.write_csv(rep / "tables" / "lambda_monthly.csv")
        pl.concat([metrics.summary(g.drop("lambda")).with_columns(pl.lit(lam).alias("lambda"))
                   for (lam,), g in lam_monthly.group_by("lambda", maintain_order=True)])           .write_csv(rep / "tables" / "lambda_summary.csv")

    chosen = lk["selection"]["feature_sets"][lk["selection"]["chosen_feature_set"]]
    return {
        "STAMP": {"lock_sha256": digest, "git": lk["git"], "data_source": lk["data_manifest"]["data_source"],
                  "snapshot_date": lk["data_manifest"]["snapshot_date"], "code_changed_since_lock": _code_drift(lk),
                  "scored_at": dt.datetime.now(dt.timezone.utc).isoformat()},
        "holdout_months": sorted({str(t) for t in panel["decision_date"].unique()}),
        "main_k": k,
        "summary": summ.to_dicts(),
        "gap_B_minus_A": gap("B"),
        "gap_B_minus_R2": gap("B", "R2"),
        "gap_R2_minus_A": gap("R2", "A"),
        "gap_C_minus_A": gap("C"),
        "gap_B_lin_minus_A": gap("B_lin"),
        "jaccard_A_B_mean": float(jac_df["jaccard_A_B"].mean()),
        "composition": comp_rows,
        "dropped_from_A": {"pools": dropped_df.height,
                           "mean_yield": dropped_df["y_yield"].mean(),
                           "collapse_share": dropped_df["y_collapse"].cast(pl.Float64).mean()},
        "added_by_B": {"pools": added_df.height,
                       "mean_yield": added_df["y_yield"].mean(),
                       "collapse_share": added_df["y_collapse"].cast(pl.Float64).mean()},
        "selection": {"feature_set": lk["selection"]["chosen_feature_set"], "lambda": chosen["lambda"],
                      "linear_lambda": lk["selection"]["linear"]["lambda"]},
    }


def holdout(cfg: dict, source: str) -> dict:
    lk, digest = _read_lock(cfg, source)
    rep = config.reports_dir(cfg, source)
    result = _score(cfg, source, lk, digest, rep, extras=True)
    (rep / "metrics.json").write_text(config.stable_json(result))
    print(f"holdout scored -> {rep / 'metrics.json'}")
    if result["STAMP"]["code_changed_since_lock"]:
        print(f"  NOTE: code changed since the lock: {result['STAMP']['code_changed_since_lock']}")
    return result


def variant_config(cfg: dict, name: str) -> dict:
    """The config for one sensitivity variant: overrides applied, its own work and reports folders."""
    import copy
    v = copy.deepcopy(cfg)
    for dotted, value in cfg["sensitivity"][name].items():
        section, key = dotted.split(".")
        v[section][key] = value
    v["paths"]["work"] = f"{cfg['paths']['work']}/sensitivity_{name}"
    return v


def variant_reports(cfg: dict, source: str, name: str):
    """reports[/synthetic]/sensitivity/<name>/, beside the main result it is compared with."""
    rep = config.reports_dir(cfg, source) / "sensitivity" / name
    for sub in ("tables", "figures"):
        (rep / sub).mkdir(parents=True, exist_ok=True)
    return rep


def sensitivity(cfg: dict, source: str) -> dict:
    """Every variant in config `sensitivity`, under the same lock and with the locked selection."""
    from . import motifs, panel as panel_mod
    lk, digest = _read_lock(cfg, source)
    out = {}
    for name in cfg.get("sensitivity") or {}:
        v = variant_config(cfg, name)
        print(f"  variant {name}: {cfg['sensitivity'][name]}")
        panel_mod.build(v, source)
        if lk["selection"]["motifs_kept"]:
            motifs.build(v, source)
        rep = variant_reports(cfg, source, name)
        res = _score(v, source, lk, digest, rep, extras=False)
        res["variant"] = {"name": name, "overrides": cfg["sensitivity"][name]}
        (rep / "metrics.json").write_text(config.stable_json(res))
        out[name] = res
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("step", choices=["validate", "lock", "holdout", "sensitivity"])
    ap.add_argument("--synthetic", action="store_true")
    ap.add_argument("--allow-dirty", action="store_true")
    args = ap.parse_args()
    cfg = config.load()
    src = "synthetic" if args.synthetic else "frozen"
    {"validate": lambda: validate(cfg, src), "lock": lambda: lock(cfg, src, args.allow_dirty),
     "holdout": lambda: holdout(cfg, src), "sensitivity": lambda: sensitivity(cfg, src)}[args.step]()


if __name__ == "__main__":
    main()
