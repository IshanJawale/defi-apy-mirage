"""Figures for the talk, drawn only from files the evaluation wrote. Each carries a footer with its
source file, the lock hash and the data source, so a SYNTHETIC figure can never pass as a result."""
from __future__ import annotations

import json

import matplotlib
import matplotlib.ticker

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import polars as pl  # noqa: E402

from . import config  # noqa: E402

INK, QUIET, ACCENT, GRID = "#222222", "#8a8a8a", "#1f5fa8", "#e6e6e6"
STYLE = {"A": dict(color=INK, lw=1.6), "B": dict(color=ACCENT, lw=2.2), "C": dict(color=ACCENT, lw=1.2, ls="--"),
         "R2": dict(color=QUIET, lw=1.4), "R1": dict(color="#bbbbbb", lw=1.0), "B_lin": dict(color=ACCENT, lw=1.0, ls=":")}
NAMES = {"A": "A: headline APY", "B": "B: model", "C": "C: B, diversified", "R1": "R1: largest TVL",
         "R2": "R2: base APY, TVL >= $10M", "B_lin": "B (linear)"}


def _base(ax, title):
    ax.set_title(title, loc="left", fontsize=12, color=INK)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    ax.grid(axis="y", color=GRID, lw=0.8)
    ax.set_axisbelow(True)


def _footer(fig, stamp):
    fig.text(0.01, 0.005, f"Source: reports/metrics.json · lock {stamp['lock_sha256'][:12]} · {stamp['data_source']}",
             fontsize=7.5, color=QUIET)


def draw(cfg: dict, source: str) -> list:
    rep = config.reports_dir(cfg, source)
    m = json.loads((rep / "metrics.json").read_text())
    stamp, k = m["STAMP"], m["main_k"]
    monthly = pl.read_csv(rep / "tables" / "monthly.csv", try_parse_dates=True)
    out = []

    fig, ax = plt.subplots(figsize=(9, 4.2))
    mk = monthly.filter(pl.col("k") == k)
    for a in ("R1", "R2", "A", "B"):
        s = mk.filter(pl.col("approach") == a).sort("decision_date")
        ax.plot(s["decision_date"].to_list(), s["mean_yield"].to_list(), label=NAMES[a], **STYLE[a])
    _base(ax, f"Realised 30-day yield of each top-{k} list, by holdout month")
    ax.set_ylabel("mean realised APY, %")
    ax.legend(frameon=False, fontsize=8.5)
    _footer(fig, stamp); out.append(_save(fig, rep, "fig1_monthly_yield"))

    summ = pl.DataFrame(m["summary"]).filter(pl.col("k") == k)
    order = [a for a in ("A", "R1", "R2", "B", "C", "B_lin") if a in summ["approach"].to_list()]
    fig, axes = plt.subplots(1, 3, figsize=(11, 3.6))
    for ax, col, title in zip(axes, ("mean_yield", "precision_at_k", "collapse_share"),
                              ("Mean realised APY, %", f"Precision@{k}", "Share that collapsed")):
        vals = [summ.filter(pl.col("approach") == a)[col][0] for a in order]
        ax.bar(order, vals, color=[ACCENT if a in ("B", "C", "B_lin") else QUIET for a in order])
        _base(ax, title)
    fig.tight_layout(rect=(0, 0.04, 1, 1)); _footer(fig, stamp); out.append(_save(fig, rep, "fig2_summary"))

    g = m["gap_B_minus_A"]
    months = list(g["per_month"].keys()); d = np.array(list(g["per_month"].values()))
    fig, ax = plt.subplots(figsize=(9, 3.8))
    ax.bar(range(len(d)), d, color=[ACCENT if v > 0 else QUIET for v in d])
    ax.axhline(0, color=INK, lw=0.8)
    ax.axhspan(g["ci95"][0], g["ci95"][1], color=ACCENT, alpha=0.12, lw=0)
    ax.axhline(g["mean"], color=ACCENT, lw=1.2)
    ax.set_xticks(range(len(d))[::3], [s[:7] for s in months][::3], fontsize=8)
    _base(ax, f"B minus A, realised APY points per month: mean {g['mean']:.2f}, 95% CI [{g['ci95'][0]:.2f}, {g['ci95'][1]:.2f}], "
              f"B ahead in {g['months_won']} of {g['months']}")
    _footer(fig, stamp); out.append(_save(fig, rep, "fig3_gap_B_minus_A"))

    full = pl.DataFrame(m["summary"])
    fig, ax = plt.subplots(figsize=(7, 3.8))
    ks = sorted(full["k"].unique().to_list())
    for a in ("A", "R2", "B"):
        s = full.filter(pl.col("approach") == a).sort("k")
        ax.plot(s["k"].to_list(), s["mean_yield"].to_list(), marker="o", label=NAMES[a], **STYLE[a])
    ax.set_xticks(ks); ax.set_xlabel("K"); ax.set_ylabel("mean realised APY, %")
    _base(ax, "Sensitivity to K"); ax.legend(frameon=False, fontsize=8.5)
    _footer(fig, stamp); out.append(_save(fig, rep, "fig4_k_sensitivity"))

    comp = pl.DataFrame(m["composition"])
    fig, axes = plt.subplots(1, 3, figsize=(11, 3.4))
    for ax, col, title in zip(axes, ("median_reward_share", "stablecoin_share", "median_headline_apy"),
                              ("Median reward share of APY", "Stablecoin share", "Median headline APY, %")):
        ax.bar(comp["approach"].to_list(), comp[col].to_list(),
               color=[ACCENT if a in ("B", "C") else QUIET for a in comp["approach"].to_list()])
        _base(ax, title)
    fig.tight_layout(rect=(0, 0.04, 1, 1)); _footer(fig, stamp); out.append(_save(fig, rep, "fig5_composition"))

    jac = pl.read_csv(rep / "tables" / "jaccard.csv", try_parse_dates=True)
    fig, ax = plt.subplots(figsize=(9, 3.2))
    ax.plot(jac["decision_date"].to_list(), jac["jaccard_A_B"].to_list(), color=ACCENT, lw=1.8)
    ax.set_ylim(0, 1); _base(ax, f"Overlap of the A and B top-{k} lists (Jaccard), mean {m['jaccard_A_B_mean']:.2f}")
    _footer(fig, stamp); out.append(_save(fig, rep, "fig6_overlap"))

    out.append(_swaps(rep, m, stamp, k))
    sens = sorted((rep / "sensitivity").glob("*/metrics.json")) if (rep / "sensitivity").exists() else []
    if sens:
        out.append(_sensitivity(rep, m, [(p.parent.name, json.loads(p.read_text())) for p in sens], stamp, k))

    cpath = config.work_dir(cfg, source) / "motif_centroids_ho.npy"
    if cpath.exists():
        c = np.load(cpath)
        fig, axes = plt.subplots(2, 6, figsize=(11, 3.6), sharey=True)
        for i, ax in enumerate(axes.flat):
            if i >= len(c):
                ax.axis("off"); continue
            ax.plot(c[i, :30], color=ACCENT, lw=1.4); ax.plot(c[i, 30:], color=QUIET, lw=1.0)
            ax.set_xticks([]); ax.set_title(f"motif {i}", fontsize=8, color=INK)
            for s in ("top", "right"):
                ax.spines[s].set_visible(False)
        fig.suptitle("First 12 trajectory motifs: APY shape (blue) and TVL change (grey), standardised", x=0.01, ha="left", fontsize=11)
        _footer(fig, stamp); out.append(_save(fig, rep, "fig8_motifs"))
    return out


def _sensitivity(rep, m, variants, stamp, k):
    """Fig 9: the headline gaps with their bootstrap 95% intervals, main run beside each variant."""
    runs = [("main (locked)", m)] + [(name.replace("_", " "), v) for name, v in variants]
    fig, axes = plt.subplots(1, 2, figsize=(11, 3.2), sharey=True)
    for ax, key, title in zip(axes, ("gap_B_minus_A", "gap_B_minus_R2"), ("B minus A", "B minus R2")):
        for i, (label, r) in enumerate(runs):
            g = r[key]
            color = ACCENT if i == 0 else QUIET
            ax.errorbar(g["mean"], i, xerr=[[g["mean"] - g["ci95"][0]], [g["ci95"][1] - g["mean"]]], fmt="o",
                        color=color, ecolor=color, elinewidth=1.6, capsize=0, markersize=6)
            ax.annotate(f"{g['mean']:+.1f}  [{g['ci95'][0]:+.1f}, {g['ci95'][1]:+.1f}]", (g["ci95"][1], i),
                        xytext=(6, 0), textcoords="offset points", va="center", fontsize=8.5, color=INK)
        ax.axvline(0, color=INK, lw=0.8)
        ax.set_yticks(range(len(runs)), [r[0] for r in runs])
        _base(ax, f"{title}, realised APY points (top-{k}), 95% interval")
        ax.grid(axis="x", color=GRID, lw=0.8); ax.grid(axis="y", visible=False)
        lo = min(min(r[key]["ci95"][0] for _, r in runs), 0); hi = max(r[key]["ci95"][1] for _, r in runs)
        ax.set_xlim(lo - 0.1 * (hi - lo + 1e-9), hi + 0.6 * (hi - lo + 1e-9))
    axes[0].invert_yaxis()  # shared y: invert once, so the locked run sits on top
    fig.tight_layout(rect=(0, 0.05, 1, 1)); _footer(fig, stamp)
    return _save(fig, rep, "fig9_sensitivity")


def _swaps(rep, m, stamp, k):
    """Fig 7: the pools B took out of A's list against the pools B put in, judged by what they paid."""
    dropped = pl.read_csv(rep / "tables" / "dropped_from_A.csv")
    added = pl.read_csv(rep / "tables" / "added_by_B.csv")
    groups = [("dropped by B\n(in A, not in B)", dropped, QUIET), ("added by B\n(in B, not in A)", added, ACCENT)]
    fig, axes = plt.subplots(1, 3, figsize=(11, 3.6))
    stats = [("Mean realised APY, %", lambda d: d["y_yield"].mean()),
             ("Median realised APY, %", lambda d: d["y_yield"].median()),
             ("Share that collapsed", lambda d: d["y_collapse"].cast(pl.Float64).mean())]
    for ax, (title, fn) in zip(axes, stats):
        vals = [fn(d) if d.height else float("nan") for _, d, _ in groups]
        bars = ax.bar([g[0] for g in groups], vals, color=[g[2] for g in groups], width=0.55)
        for b_, v in zip(bars, vals):
            if v == v:
                ax.annotate(f"{v:.0%}" if "Share" in title else f"{v:.1f}", (b_.get_x() + b_.get_width() / 2, v),
                            ha="center", va="bottom", fontsize=9, color=INK, xytext=(0, 2), textcoords="offset points")
        _base(ax, title)
        ax.tick_params(axis="x", labelsize=8.5)
        if "Share" in title:
            ax.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1.0))
    fig.suptitle(f"Swaps between the A and B top-{k} lists over the holdout: {dropped.height} pool-months dropped, "
                 f"{added.height} added", x=0.01, ha="left", fontsize=11)
    fig.tight_layout(rect=(0, 0.04, 1, 0.94)); _footer(fig, stamp)
    return _save(fig, rep, "fig7_swaps")


def _save(fig, rep, name):
    path = rep / "figures" / f"{name}.png"
    fig.savefig(path, dpi=160, bbox_inches="tight")
    plt.close(fig)
    return path
