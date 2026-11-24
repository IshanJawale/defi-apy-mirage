"""Approach B: predict realised yield and collapse risk, rank by yield - lambda x P(collapse).

Two LightGBM models (a Huber regressor on y_yield, a binary classifier on y_collapse) plus a linear
variant (ridge + logistic regression) on the same information. Hyperparameters, lambda and whether the
motif features stay in are all chosen on 2024 validation months only, with quarterly folds:

    fold q (a quarter of 2024): train on decision dates whose 30-day window closed before q starts
    (t + 30 days <= q), predict the months in q. This purge stops a training label from overlapping
    the period being validated.
"""
from __future__ import annotations

import datetime as dt
import itertools
import warnings

import lightgbm as lgb
import numpy as np
import polars as pl
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.preprocessing import StandardScaler

from . import config, metrics, rules

warnings.filterwarnings("ignore", message=".*X does not have valid feature names.*")

LINEAR_NUMERIC = ["apy_now", "apy_base_now", "apy_reward_now", "reward_share", "apy_mean_7", "apy_sd_7",
                  "apy_mean_30", "apy_sd_30", "apy_slope_30", "age_days", "log_tvl", "tvl_chg_7", "tvl_chg_30",
                  "project_pools_live", "rank_apy", "rank_apy_base", "rank_tvl", "stablecoin"]


def load(cfg: dict, source: str, phase: str) -> pl.DataFrame:
    """Panel with the motif columns of the matching codebook ('val' or 'ho') renamed to motif_id/dist."""
    w = config.work_dir(cfg, source)
    p = pl.read_parquet(w / "panel.parquet")
    mpath = w / "motifs.parquet"
    if cfg["motifs"]["enabled"] and mpath.exists():
        m = pl.read_parquet(mpath).select("pool_id", "decision_date",
                                          pl.col(f"motif_id_{phase}").alias("motif_id"),
                                          pl.col(f"motif_dist_{phase}").alias("motif_dist"))
        p = p.join(m, on=["pool_id", "decision_date"], how="left")
    else:
        p = p.with_columns(pl.lit(None, dtype=pl.Int64).alias("motif_id"), pl.lit(None, dtype=pl.Float64).alias("motif_dist"))
    return p.sort("decision_date", "pool_id")


def feature_list(cfg: dict, with_motifs: bool) -> list[str]:
    feats = list(cfg["feature_allow_list"])
    return feats if with_motifs else [f for f in feats if not f.startswith("motif_")]


class Encoder:
    """Turns allow-listed columns into a float matrix; categoricals become integer codes learned on
    the training rows only (unseen values -> -1, which LightGBM treats as missing)."""

    def __init__(self, features: list[str], cats: list[str]):
        allowed = set(features)
        self.features = features
        self.cats = [c for c in cats if c in allowed]
        self.maps: dict[str, dict] = {}

    def fit(self, df: pl.DataFrame) -> "Encoder":
        for c in self.cats:
            vc = df[c].drop_nulls().cast(pl.String).value_counts()
            vals = vc.sort(["count", c], descending=[True, False])[c].to_list()
            self.maps[c] = {v: i for i, v in enumerate(vals)}
        return self

    def transform(self, df: pl.DataFrame) -> np.ndarray:
        cols = []
        for f in self.features:
            if f in self.maps:
                mp = self.maps[f]
                cols.append(df[f].cast(pl.String).replace_strict(mp, default=-1, return_dtype=pl.Int64).fill_null(-1).to_numpy().astype(np.float64))
            else:
                cols.append(df[f].cast(pl.Float64).to_numpy().astype(np.float64))
        return np.column_stack(cols)

    @property
    def cat_idx(self) -> list[int]:
        return [self.features.index(c) for c in self.cats]


def _lgb_params(cfg: dict, num_leaves: int, min_data: int) -> dict:
    m = cfg["model"]
    return dict(n_estimators=m["n_estimators"], learning_rate=m["learning_rate"], num_leaves=num_leaves,
                min_child_samples=min_data, random_state=m["seed"], deterministic=True, force_row_wise=True,
                n_jobs=1, verbose=-1)


def check_allowed(cfg: dict, features: list[str]) -> None:
    """Refuse any model input outside the config allow-list (outcomes, snapshot fields, ids...)."""
    bad = sorted(set(features) - set(cfg["feature_allow_list"]))
    if bad:
        raise ValueError(f"features outside feature_allow_list would reach the model: {bad}")


def check_fold(cfg: dict, train: pl.DataFrame, test: pl.DataFrame, before: dt.date) -> None:
    """No holdout date in training or validation, and every training window closed before `before`."""
    h0 = cfg["split"]["holdout_start"]
    h = dt.timedelta(days=cfg["decision"]["horizon_days"])
    if train.height:
        assert train["decision_date"].max() + h <= before, "purge violated: a training window overlaps the fold"
        assert train["decision_date"].max() < h0, "a holdout date reached training"
    assert test["decision_date"].max() < h0, "a holdout date reached validation"


def fit_predict_gbm(cfg, train, test, features, num_leaves, min_data):
    check_allowed(cfg, features)
    enc = Encoder(features, cfg["categorical_features"]).fit(train)
    xtr, xte = enc.transform(train), enc.transform(test)
    p = _lgb_params(cfg, num_leaves, min_data)
    reg = lgb.LGBMRegressor(objective="huber", alpha=cfg["model"]["huber_alpha"], **p)
    reg.fit(xtr, train["y_yield"].to_numpy(), categorical_feature=enc.cat_idx)
    y_c = train["y_collapse"].cast(pl.Int8).to_numpy()
    if y_c.min() == y_c.max():
        prob = np.full(len(test), float(y_c.mean()))
    else:
        clf = lgb.LGBMClassifier(objective="binary", **p)
        clf.fit(xtr, y_c, categorical_feature=enc.cat_idx)
        prob = clf.predict_proba(xte)[:, 1]
    return reg.predict(xte), prob


def _linear_matrix(train: pl.DataFrame, test: pl.DataFrame, cfg: dict):
    top = (train["chain"].value_counts().sort(["count", "chain"], descending=[True, False])["chain"]
           .head(cfg["model"]["top_chains_for_ridge"]).to_list())
    def mat(df):
        num = df.select([pl.col(c).cast(pl.Float64) for c in LINEAR_NUMERIC])
        oh = df.select([(pl.col("chain") == c).cast(pl.Float64).alias(f"chain_{c}") for c in top]
                       + [(pl.col("exposure") == "multi").cast(pl.Float64).alias("multi")])
        return pl.concat([num, oh], how="horizontal")
    a, b = mat(train), mat(test)
    med = a.median().row(0, named=True)  # medians from training rows only
    fill = [pl.col(c).fill_nan(None).fill_null(med[c] if med[c] is not None else 0.0) for c in a.columns]
    a = a.with_columns(fill).to_numpy()
    b = b.with_columns(fill).to_numpy()
    sc = StandardScaler().fit(a)
    return sc.transform(a), sc.transform(b)


def fit_predict_linear(cfg, train, test):
    check_allowed(cfg, LINEAR_NUMERIC + ["chain", "exposure"])
    xtr, xte = _linear_matrix(train, test, cfg)
    reg = Ridge(alpha=cfg["model"]["ridge_alpha"]).fit(xtr, train["y_yield"].to_numpy())
    y_c = train["y_collapse"].cast(pl.Int8).to_numpy()
    if y_c.min() == y_c.max():
        prob = np.full(len(test), float(y_c.mean()))
    else:
        prob = LogisticRegression(C=1.0, max_iter=2000).fit(xtr, y_c).predict_proba(xte)[:, 1]
    return reg.predict(xte), prob


def quarter_folds(cfg: dict, dates: list[dt.date]) -> list[tuple[dt.date, list[dt.date]]]:
    v0, h0 = cfg["split"]["validation_start"], cfg["split"]["holdout_start"]
    starts = [dt.date(v0.year, mth, 1) for mth in (1, 4, 7, 10)]
    folds = []
    for i, q in enumerate(starts):
        q_end = starts[i + 1] if i + 1 < len(starts) else h0
        months = [d for d in dates if q <= d < q_end and d < h0]
        if months:
            folds.append((q, months))
    return folds


def train_rows(panel: pl.DataFrame, before: dt.date, cfg: dict) -> pl.DataFrame:
    """Rows whose whole outcome window has closed before `before` (the purge)."""
    h = dt.timedelta(days=cfg["decision"]["horizon_days"])
    return panel.filter((pl.col("decision_date") + h) <= before).drop_nulls("y_yield")


def scores_to_lists(scored: pl.DataFrame, approach: str, k: int, cfg: dict, diversify: bool = False) -> pl.DataFrame:
    if diversify:
        return rules.diversified(scored, approach, k, cfg)
    return rules.top_k(scored, pl.col("score"), approach, k)


def _lambda_pick(val: pl.DataFrame, pred: str, prob: str, cfg: dict) -> tuple[float, dict]:
    k = cfg["decision"]["main_k"]
    table = {}
    for lam in cfg["model"]["lambda_grid"]:
        scored = val.with_columns((pl.col(pred) - lam * pl.col(prob)).alias("score"))
        s = metrics.summary(metrics.per_month(scores_to_lists(scored, "B", k, cfg), val)).row(0, named=True)
        table[lam] = {"precision_at_k": s["precision_at_k"], "mean_yield": s["mean_yield"], "collapse_share": s["collapse_share"],
                      "mean_headline": s["mean_headline"]}
    best = max(table, key=lambda l: (round(table[l]["precision_at_k"], 6), -l))
    return float(best), table


def select(cfg: dict, source: str) -> dict:
    """Model selection on 2024 validation months. Never touches holdout rows."""
    panel = load(cfg, source, "val").filter(pl.col("decision_date") < cfg["split"]["holdout_start"])
    dates = sorted(panel["decision_date"].unique().to_list())
    folds = quarter_folds(cfg, dates)
    if not folds:
        raise SystemExit("no validation months: the data does not reach the validation year")
    val_rows = panel.filter(pl.col("decision_date").is_in([m for _, ms in folds for m in ms]))
    has_motifs = val_rows["motif_id"].is_not_null().any()
    grid = list(itertools.product(cfg["model"]["grid"]["num_leaves"], cfg["model"]["grid"]["min_data_in_leaf"]))

    report: dict = {"folds": [{"train_before": str(q), "months": [str(m) for m in ms]} for q, ms in folds],
                    "feature_sets": {}}
    best_set = None
    for name, with_m in (("with_motifs", True), ("without_motifs", False)):
        if with_m and not has_motifs:
            continue
        feats = feature_list(cfg, with_m)
        preds = {}
        for nl, md in grid:
            parts = []
            for q, months in folds:
                tr = train_rows(panel, q, cfg)
                te = panel.filter(pl.col("decision_date").is_in(months))
                check_fold(cfg, tr, te, q)
                yhat, phat = fit_predict_gbm(cfg, tr, te, feats, nl, md)
                parts.append(te.with_columns(pl.Series("yhat", yhat), pl.Series("phat", phat)))
            preds[(nl, md)] = pl.concat(parts)
        reg_pick = max(grid, key=lambda g: metrics.within_date_spearman(preds[g], "yhat"))
        clf_pick = min(grid, key=lambda g: metrics.log_loss(preds[g]["y_collapse"].cast(pl.Int8).to_numpy(),
                                                            preds[g]["phat"].to_numpy()))
        val = preds[reg_pick].with_columns(preds[clf_pick]["phat"].alias("phat"))
        lam, lam_table = _lambda_pick(val, "yhat", "phat", cfg)
        entry = {"regressor": {"num_leaves": reg_pick[0], "min_data_in_leaf": reg_pick[1],
                               "spearman": metrics.within_date_spearman(val, "yhat")},
                 "classifier": {"num_leaves": clf_pick[0], "min_data_in_leaf": clf_pick[1],
                                "log_loss": metrics.log_loss(val["y_collapse"].cast(pl.Int8).to_numpy(), val["phat"].to_numpy())},
                 "lambda": lam, "lambda_table": {str(k): v for k, v in lam_table.items()},
                 "validation_precision_at_k": lam_table[lam]["precision_at_k"],
                 "validation_mean_yield": lam_table[lam]["mean_yield"]}
        report["feature_sets"][name] = entry
        if best_set is None or entry["validation_precision_at_k"] > report["feature_sets"][best_set]["validation_precision_at_k"]:
            best_set = name
    report["chosen_feature_set"] = best_set
    report["motifs_kept"] = best_set == "with_motifs"

    # linear variant, same folds
    parts = []
    for q, months in folds:
        tr = train_rows(panel, q, cfg)
        te = panel.filter(pl.col("decision_date").is_in(months))
        check_fold(cfg, tr, te, q)
        yhat, phat = fit_predict_linear(cfg, tr, te)
        parts.append(te.with_columns(pl.Series("yhat", yhat), pl.Series("phat", phat)))
    lin = pl.concat(parts)
    lam_lin, lam_lin_table = _lambda_pick(lin, "yhat", "phat", cfg)
    report["linear"] = {"lambda": lam_lin, "spearman": metrics.within_date_spearman(lin, "yhat"),
                        "lambda_table": {str(k): v for k, v in lam_lin_table.items()}}

    # reference rules on the same validation months
    k = cfg["decision"]["main_k"]
    ref = metrics.summary(metrics.per_month(rules.simple_rules(val_rows, k, cfg), val_rows))
    report["rules_on_validation"] = ref.to_dicts()
    return report


def final_predictions(cfg: dict, source: str, lock: dict) -> pl.DataFrame:
    """Train on every date whose window closed before the holdout, predict the holdout months."""
    sel = lock["selection"]
    chosen = sel["feature_sets"][sel["chosen_feature_set"]]
    panel = load(cfg, source, "ho")
    h0 = cfg["split"]["holdout_start"]
    tr = train_rows(panel, h0, cfg)
    te = panel.filter(pl.col("decision_date") >= h0).drop_nulls("y_yield")
    assert tr["decision_date"].max() + dt.timedelta(days=cfg["decision"]["horizon_days"]) <= h0, "purge violated"
    feats = feature_list(cfg, sel["motifs_kept"])
    r, c = chosen["regressor"], chosen["classifier"]
    yhat, _ = fit_predict_gbm(cfg, tr, te, feats, r["num_leaves"], r["min_data_in_leaf"])
    _, phat = fit_predict_gbm(cfg, tr, te, feats, c["num_leaves"], c["min_data_in_leaf"])
    ylin, plin = fit_predict_linear(cfg, tr, te)
    return te.with_columns(
        pl.Series("yhat", yhat), pl.Series("phat", phat),
        pl.Series("yhat_lin", ylin), pl.Series("phat_lin", plin),
        (pl.Series(yhat) - chosen["lambda"] * pl.Series(phat)).alias("score_B"),
        (pl.Series(ylin) - sel["linear"]["lambda"] * pl.Series(plin)).alias("score_B_lin"),
    )
