"""Figures for the explainer PDF, drawn from the pipeline's own output files (never retyped numbers).

    .venv/Scripts/python docs/explainer/make_figures.py

Writes SVGs into docs/explainer/figures/. Figures marked "computed for this report" are descriptive summaries of
data/work/frozen/panel.parquet; they choose nothing and do not change any result.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import polars as pl

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "figures"
OUT.mkdir(exist_ok=True)
REP = ROOT / "reports"
WORK = ROOT / "data" / "work" / "frozen"

# palette (same tokens as the dashboard)
INK, INK2, INK3, RULE, BG = "#103A42", "#42747A", "#858782", "#DEDCD3", "#FBFAF6"
COL = {"B": "#CC6A93", "A": "#174D56", "R2": "#B58A10", "C": "#E09AB6", "R1": "#8C8E88", "B_lin": "#7E3A60"}
DASH = {"C": (0, (6, 3)), "B_lin": (0, (1.5, 2))}
WIDTH = {"B": 2.6, "A": 2.0, "R2": 1.7, "C": 1.8, "R1": 1.4, "B_lin": 1.7}
NAMES = {"A": "A · top headline APY", "R1": "R1 · largest TVL", "R2": "R2 · top base APY, TVL ≥ $10M", "B": "B · model (LightGBM)",
         "C": "C · model, diversified", "B_lin": "B lin · model (linear)"}
CORAL, SAGE, MUSTARD = "#E97970", "#5F9F75", "#F1D56D"
ORDER = ["B", "A", "R2", "C", "R1", "B_lin"]

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9.5, "axes.edgecolor": RULE, "axes.labelcolor": INK2, "xtick.color": INK2,
    "ytick.color": INK2, "axes.titlecolor": INK, "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True,
    "grid.color": "#ECE9E0", "grid.linewidth": 0.8, "axes.axisbelow": True, "svg.fonttype": "none", "figure.facecolor": "none",
    "axes.facecolor": "none", "legend.frameon": False, "xtick.major.size": 0, "ytick.major.size": 0, "axes.titlesize": 10.5,
    "axes.titleweight": "bold", "axes.titlelocation": "left", "axes.titlepad": 10,
})


def save(fig, name: str) -> None:
    fig.savefig(OUT / f"{name}.svg", bbox_inches="tight", pad_inches=0.05)
    plt.close(fig)
    print("wrote", name)


def gridy(ax):
    ax.grid(axis="x", visible=False)


met = json.loads((REP / "metrics.json").read_text())
sel = json.loads((REP / "selection.json").read_text())
sens = {p.parent.name: json.loads(p.read_text()) for p in sorted((REP / "sensitivity").glob("*/metrics.json"))}
monthly = pl.read_csv(REP / "tables" / "monthly.csv", try_parse_dates=True)
K = met["main_k"]
months = met["holdout_months"]
summ = {r["approach"]: r for r in met["summary"] if r["k"] == K}
panel = pl.read_parquet(WORK / "panel.parquet")

# ------------------------------------------------------------------------------------------------ theory figures
def fig_compound():
    """APR vs APY: the same nominal rate compounded more often pays more (pure arithmetic, not data)."""
    apr = np.linspace(0, 200, 201)
    fig, ax = plt.subplots(figsize=(6.4, 2.9))
    for n, lab, c, ls in [(1, "paid once a year (APY = APR)", INK3, "-"), (12, "compounded monthly", INK2, "--"), (365, "compounded daily", COL["B"], "-")]:
        ax.plot(apr, ((1 + apr / 100 / n) ** n - 1) * 100, color=c, lw=2, ls=ls, label=lab)
    ax.set_xlabel("Quoted annual rate, APR (%)")
    ax.set_ylabel("Effective annual yield, APY (%)")
    ax.legend(loc="upper left")
    ax.set_xlim(0, 200)
    gridy(ax)
    save(fig, "compound")


def fig_rtm():
    """Computed for this report from panel.parquet: pools sorted into 20 bins by their within-date APY percentile;
    mean advertised APY at t against mean realised APY over the next 30 days."""
    p = panel.filter(pl.col("y_yield").is_not_null())
    p = p.with_columns((pl.col("rank_apy") * 20).floor().clip(0, 19).cast(pl.Int32).alias("bin"))
    g = p.group_by("bin").agg(pl.col("apy_now").mean().alias("adv"), pl.col("y_yield").mean().alias("paid"),
                              pl.len().alias("n")).sort("bin")
    x = (g["bin"].to_numpy() + 0.5) * 5
    fig, ax = plt.subplots(figsize=(6.4, 3.1))
    ax.plot(x, g["adv"], color=INK, lw=2, marker="o", ms=3.5, label="advertised APY on the decision date")
    ax.plot(x, g["paid"], color=COL["B"], lw=2.4, marker="o", ms=3.5, label="realised APY over the next 30 days")
    ax.fill_between(x, g["paid"], g["adv"], where=g["adv"] > g["paid"], color=CORAL, alpha=0.12, lw=0)
    ax.fill_between(x, g["adv"], g["paid"], where=g["paid"] > g["adv"], color=SAGE, alpha=0.14, lw=0)
    ax.set_yscale("log")
    ax.set_ylim(0.004, 400)
    ticks = [0.01, 0.1, 1, 10, 100]
    ax.set_yticks(ticks, ["0.01%", "0.1%", "1%", "10%", "100%"])
    ax.minorticks_off()
    ax.set_xlabel("Pool's APY percentile among that day's eligible pools (0 = lowest, 100 = highest)")
    ax.set_ylabel("Mean APY (log scale)")
    ax.legend(loc="lower right")
    gridy(ax)
    save(fig, "rtm")
    last = g.tail(1).row(0, named=True)
    return {"top_adv": last["adv"], "top_paid": last["paid"], "rows": p.height}


def fig_reward_retention():
    """Computed for this report: among pools in the top decile of APY on their date, how much of the advertised
    rate was actually paid, by how much of the APY came from token rewards."""
    p = panel.filter(pl.col("y_yield").is_not_null() & (pl.col("rank_apy") >= 0.9))
    bins = [(0, 0.0001, "0%"), (0.0001, 0.25, "0–25%"), (0.25, 0.5, "25–50%"), (0.5, 0.75, "50–75%"), (0.75, 1.01, "75–100%")]
    rows = []
    for lo, hi, lab in bins:
        s = p.filter((pl.col("reward_share") >= lo) & (pl.col("reward_share") < hi))
        if s.height:
            rows.append((lab, s["apy_now"].mean(), s["y_yield"].mean(), s.height, s["y_collapse"].cast(pl.Float64).mean()))
    fig, ax = plt.subplots(figsize=(6.4, 2.9))
    xs = np.arange(len(rows))
    ax.bar(xs - 0.2, [r[1] for r in rows], 0.38, color=INK, label="advertised at t")
    ax.bar(xs + 0.2, [r[2] for r in rows], 0.38, color=COL["B"], label="paid over the next 30 days")
    for i, r in enumerate(rows):
        ax.text(i + 0.2, r[2], f"{r[2] / r[1] * 100:.0f}%\nkept", ha="center", va="bottom", fontsize=8, color=INK)
    ax.set_xticks(xs, [f"{r[0]}\n(n = {r[3]:,})" for r in rows])
    ax.set_xlabel("Share of the advertised APY that came from token rewards")
    ax.set_ylabel("Mean APY (%)")
    ax.set_ylim(0, 125)
    ax.legend(loc="upper center", ncol=2, bbox_to_anchor=(0.5, 1.13))
    ax.grid(axis="x", visible=False)
    save(fig, "reward_retention")
    return rows


def fig_eligible():
    g = panel.group_by("decision_date").len().sort("decision_date")
    d = g["decision_date"].to_list()
    c = [SAGE if str(x) < "2024-01-01" else (INK2 if str(x) < "2025-01-01" else COL["B"]) for x in d]
    c = ["#C9C5B8" if str(x) < "2024-01-01" else (INK2 if str(x) < "2025-01-01" else COL["B"]) for x in d]
    fig, ax = plt.subplots(figsize=(6.6, 2.6))
    ax.bar(range(len(d)), g["len"], color=c, width=0.8)
    ticks = [i for i, x in enumerate(d) if x.month == 1 or i == 0]
    ax.set_xticks(ticks, [d[i].strftime("%b %Y") for i in ticks])
    ax.set_ylabel("Eligible pools")
    from matplotlib.patches import Patch
    ax.legend(handles=[Patch(color="#C9C5B8", label="training only"), Patch(color=INK2, label="validation (2024)"),
                       Patch(color=COL["B"], label="holdout (Jan 2025 – Oct 2026)")], loc="upper left", ncol=3, fontsize=8.5)
    ax.grid(axis="x", visible=False)
    save(fig, "eligible")
    return {"first": str(d[0]), "first_n": int(g["len"][0]), "last_n": int(g["len"][-1]), "dates": len(d), "rows": panel.height}


# ------------------------------------------------------------------------------------------------ results figures
def series(appr: str, measure="mean_yield", k=K):
    s = monthly.filter((pl.col("approach") == appr) & (pl.col("k") == k)).sort("decision_date")
    return [str(x)[:10] for x in s["decision_date"]], s[measure].to_numpy()


def fig_monthly():
    fig, (ax, bx) = plt.subplots(2, 1, figsize=(6.8, 5.0), sharex=True, gridspec_kw={"height_ratios": [2.2, 1], "hspace": 0.12})
    for a in ["R2", "A", "B"]:
        d, v = series(a)
        ax.plot(range(len(d)), v, color=COL[a], lw=WIDTH[a], label=NAMES[a])
    ax.set_ylabel("Realised APY, %")
    ax.set_ylim(0, None)
    ax.legend(loc="upper left", fontsize=8.5)
    gridy(ax)
    gap = met["gap_B_minus_A"]
    vals = [gap["per_month"][m] for m in months]
    lo, hi = gap["ci95"]
    bx.axhspan(lo, hi, color=COL["B"], alpha=0.13, lw=0, label="95% interval of the mean gap")
    bx.bar(range(len(vals)), vals, color=[COL["B"] if v >= 0 else COL["A"] for v in vals], width=0.7)
    bx.axhline(0, color=INK, lw=0.8)
    bx.axhline(gap["mean"], color=COL["B"], lw=1.3, ls="--", label=f"mean +{gap['mean']:.2f}")
    bx.set_ylabel("B − A, points")
    bx.legend(loc="upper left", fontsize=8, ncol=2)
    gridy(bx)
    bx.set_xticks(range(0, len(months), 3), [f"{m[5:7]}/{m[2:4]}" for m in months[::3]])
    bx.set_xlabel("Decision month (MM/YY)")
    save(fig, "monthly")


def fig_summary():
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(6.8, 2.8), gridspec_kw={"wspace": 0.55})
    order = ["B_lin", "B", "A", "C", "R2", "R1"]
    y = np.arange(len(order))[::-1]
    ax.barh(y, [summ[a]["mean_yield"] for a in order], color=[COL[a] for a in order], height=0.62)
    for yi, a in zip(y, order):
        ax.text(summ[a]["mean_yield"] + 3, yi, f"{summ[a]['mean_yield']:.1f}%", va="center", fontsize=8.5, color=INK)
    ax.set_yticks(y, [NAMES[a].split(" · ")[0] for a in order])
    ax.set_title("Mean realised APY, top 30")
    ax.set_xlim(0, 215)
    ax.grid(axis="y", visible=False)
    bx.barh(y, [summ[a]["collapse_share"] * 100 for a in order], color=CORAL, height=0.62)
    for yi, a in zip(y, order):
        bx.text(summ[a]["collapse_share"] * 100 + 0.4, yi, f"{summ[a]['collapse_share'] * 100:.1f}%", va="center", fontsize=8.5, color=INK)
    bx.set_yticks(y, [NAMES[a].split(" · ")[0] for a in order])
    bx.set_title("Picks that collapsed")
    bx.set_xlim(0, 21)
    bx.grid(axis="y", visible=False)
    save(fig, "summary")


def fig_promised():
    fig, ax = plt.subplots(figsize=(5.6, 3.5))
    order = ["A", "B", "C", "R2"]

    def spread(vals, gap):  # push labels apart so none overlap (keeps their order)
        idx = sorted(range(len(vals)), key=lambda i: -vals[i]); out = list(vals); last = None
        for i in idx:
            out[i] = vals[i] if last is None else min(vals[i], last - gap); last = out[i]
        return out
    left = spread([summ[a]["mean_headline"] for a in order], 13)
    right = spread([summ[a]["mean_yield"] for a in order], 15)
    for j, a in enumerate(order):
        r = summ[a]
        ax.plot([0, 1], [r["mean_headline"], r["mean_yield"]], color=COL[a], lw=WIDTH[a] + 0.4, ls=DASH.get(a, "-"), marker="o", ms=5)
        ax.text(-0.04, left[j], f"{a}  {r['mean_headline']:.0f}%", ha="right", va="center", fontsize=8.5, color=INK)
        ax.text(1.04, right[j], f"{a}  {r['mean_yield']:.0f}%  ({r['mean_yield'] / r['mean_headline'] * 100:.0f}% kept)", ha="left", va="center", fontsize=8.5, color=INK)
    ax.set_xticks([0, 1], ["advertised on the decision date", "paid over the next 30 days"])
    ax.set_xlim(-0.45, 1.6)
    ax.set_ylabel("Mean APY of the list, %")
    ax.set_ylim(0, 250)
    gridy(ax)
    save(fig, "promised")


def fig_forest():
    # the run without the APY cap is orders of magnitude wider; it is reported in a table instead of squashing these axes
    runs = [("Main result", met, COL["B"])] + [("Only pools with TVL ≥ $10M", m, INK3) for n, m in sens.items() if n == "min_tvl_10m"]
    gaps = [("gap_B_minus_A", "B − A"), ("gap_B_lin_minus_A", "B lin − A"), ("gap_C_minus_A", "C − A"), ("gap_B_minus_R2", "B − R2")]
    fig, axes = plt.subplots(len(gaps), 1, figsize=(6.6, 4.4), gridspec_kw={"hspace": 1.0})
    for ax, (key, lab) in zip(axes, gaps):
        rs = [(n, m[key], c) for n, m, c in runs if key in m]
        for i, (n, g, c) in enumerate(rs[::-1]):
            ax.plot(g["ci95"], [i, i], color=c, lw=2.6 if c != INK3 else 1.8, solid_capstyle="round")
            ax.plot([g["mean"]], [i], "o", color=c, ms=6.5 if c != INK3 else 5, mec="white", mew=1.2)
        ax.axvline(0, color=INK, lw=0.9)
        ax.set_yticks(range(len(rs)), [n for n, _, _ in rs[::-1]], fontsize=8.5)
        ax.set_title(lab, fontsize=10)
        ax.grid(axis="y", visible=False)
        ax.set_ylim(-0.6, len(rs) - 0.4)
    axes[-1].set_xlabel("Mean monthly gap with 95% bootstrap interval, APY points (each panel has its own scale)")
    save(fig, "forest")


def fig_k():
    fig, ax = plt.subplots(figsize=(5.6, 2.9))
    ks = [10, 30, 50]
    for a in ["B_lin", "B", "A", "C", "R2"]:
        v = [next(r["mean_yield"] for r in met["summary"] if r["k"] == k and r["approach"] == a) for k in ks]
        ax.plot(ks, v, color=COL[a], lw=WIDTH[a], ls=DASH.get(a, "-"), marker="o", ms=4, label=NAMES[a].split(" · ")[0])
    ax.set_xticks(ks, ["top 10", "top 30", "top 50"])
    ax.set_ylabel("Mean realised APY, %")
    ax.legend(ncol=5, loc="upper right", fontsize=8.3)
    ax.set_ylim(0, 340)
    gridy(ax)
    save(fig, "k")


def fig_lambda():
    grid = sorted(float(l) for l in sel["feature_sets"]["without_motifs"]["lambda_table"])
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(6.8, 2.7), gridspec_kw={"wspace": 0.38})
    sets = [("without_motifs", "LightGBM, no motifs (chosen)", COL["B"], "-"), ("with_motifs", "LightGBM, with motifs", INK3, "--")]
    for key, lab, c, ls in sets:
        t = sel["feature_sets"][key]["lambda_table"]
        at = lambda l: next(v for k, v in t.items() if float(k) == l)
        ax.plot(range(len(grid)), [at(l)["precision_at_k"] * 360 for l in grid], color=c, ls=ls, lw=2, marker="o", ms=4, label=lab)
        bx.plot(range(len(grid)), [at(l)["collapse_share"] * 100 for l in grid], color=c, ls=ls, lw=2, marker="o", ms=4)
    t = sel["linear"]["lambda_table"]
    at = lambda l: next(v for k, v in t.items() if float(k) == l)
    ax.plot(range(len(grid)), [at(l)["precision_at_k"] * 360 for l in grid], color=COL["B_lin"], ls=":", lw=2, marker="o", ms=4, label="linear")
    bx.plot(range(len(grid)), [at(l)["collapse_share"] * 100 for l in grid], color=COL["B_lin"], ls=":", lw=2, marker="o", ms=4)
    for x_ in (ax, bx):
        x_.set_xticks(range(len(grid)), [f"{l:g}" for l in grid])
        x_.set_xlabel("λ (APY points per unit of collapse probability)")
        x_.axvspan(len(grid) - 1.3, len(grid) - 0.7, color=MUSTARD, alpha=0.35, lw=0)
        gridy(x_)
    ax.set_title("Good picks out of 360 (2024)")
    bx.set_title("Collapse share of picks, % (2024)")
    ax.legend(fontsize=8, loc="upper center", bbox_to_anchor=(1.2, -0.32), ncol=3)
    save(fig, "lambda")


def fig_swap():
    d, a = met["dropped_from_A"], met["added_by_B"]
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(6.4, 1.9), gridspec_kw={"wspace": 0.6})
    ax.barh([1, 0], [d["mean_yield"], a["mean_yield"]], color=[COL["A"], COL["B"]], height=0.6)
    bx.barh([1, 0], [d["collapse_share"] * 100, a["collapse_share"] * 100], color=[COL["A"], COL["B"]], height=0.6)
    for x_, vals, f in ((ax, [d["mean_yield"], a["mean_yield"]], "{:.1f}%"), (bx, [d["collapse_share"] * 100, a["collapse_share"] * 100], "{:.1f}%")):
        for yy, v in zip([1, 0], vals):
            x_.text(v * 1.02, yy, f.format(v), va="center", fontsize=8.5, color=INK)
        x_.set_yticks([1, 0], [f"dropped from A ({d['pools']})", f"added by B ({a['pools']})"])
        x_.grid(axis="y", visible=False)
    ax.set_title("Realised APY, next 30 days")
    bx.set_title("Collapsed within 30 days")
    ax.set_xlim(0, 115)
    bx.set_xlim(0, 18)
    save(fig, "swap")


def fig_bootstrap():
    g = met["gap_B_minus_A"]
    x = np.array([g["per_month"][m] for m in months])
    rng = np.random.default_rng(11)
    means = rng.choice(x, size=(10000, len(x)), replace=True).mean(axis=1)
    lo, hi = np.quantile(means, [0.025, 0.975])
    fig, ax = plt.subplots(figsize=(6.2, 2.6))
    ax.hist(means, bins=60, color=COL["B"], alpha=0.75)
    for v, lab in ((lo, f"2.5th pct {lo:.2f}"), (hi, f"97.5th pct {hi:.2f}")):
        ax.axvline(v, color=INK, lw=1.2, ls="--")
        ax.text(v, ax.get_ylim()[1] * 0.92, " " + lab, fontsize=8.3, color=INK, ha="left")
    ax.axvline(0, color=CORAL, lw=1.5)
    ax.text(0.2, ax.get_ylim()[1] * 0.55, "zero:\nno gap", color=CORAL, fontsize=8.3)
    ax.set_xlabel("Mean monthly B − A gap in one bootstrap resample of the 22 months (APY points)")
    ax.set_ylabel("Resamples")
    ax.set_xlim(min(-0.8, means.min()), means.max() + 0.5)
    gridy(ax)
    save(fig, "bootstrap")
    return float(lo), float(hi), x


def fig_motifs():
    prof = pl.read_csv(WORK / "motif_profile_ho.csv")
    fig, ax = plt.subplots(figsize=(5.8, 3.0))
    s = (prof["rows"].to_numpy() / prof["rows"].max()) * 260 + 12
    ax.scatter(prof["median_yield"], prof["collapse_rate"] * 100, s=s, color=INK2, alpha=0.28, edgecolor=INK2, lw=0.8)
    ax.set_xlabel("Median realised APY after the shape (%)")
    ax.set_ylabel("Share followed by a collapse (%)")
    gridy(ax)
    save(fig, "motif_scatter")
    cent = np.load(WORK / "motif_centroids_ho.npy")
    o = prof.sort("collapse_rate")
    pick = [o["motif_id"][0], o["motif_id"][1], o["motif_id"][-2], o["motif_id"][-1]]
    fig, axes = plt.subplots(1, 4, figsize=(6.8, 1.9), sharey=True, gridspec_kw={"wspace": 0.12})
    for ax, mid in zip(axes, pick):
        r = prof.filter(pl.col("motif_id") == mid).row(0, named=True)
        ax.plot(range(-30, 0), cent[mid][:30], color=COL["B"], lw=2, label="APY shape")
        ax.plot(range(-30, 0), cent[mid][30:], color=INK3, lw=1.4, label="daily TVL change")
        ax.axhline(0, color=INK, lw=0.6)
        ax.set_title(f"#{mid}: {r['collapse_rate'] * 100:.1f}% collapsed", fontsize=8.6)
        ax.set_xticks([-30, -15, -1])
        ax.tick_params(labelsize=7.5)
        gridy(ax)
    axes[0].legend(fontsize=7, loc="lower left")
    save(fig, "motif_shapes")
    return prof


def fig_timeline():
    fig, ax = plt.subplots(figsize=(6.8, 1.55))
    import datetime as dt
    D = lambda s: dt.date.fromisoformat(s)
    spans = [("2022-04-01", "2024-01-01", "#C9C5B8", INK, "earlier months: training only"), ("2024-01-01", "2025-01-01", INK2, "#FBFAF6", "2024: choices made"),
             ("2025-01-01", "2026-11-01", COL["B"], INK, "holdout: scored once")]
    for a, b, c, tc, lab in spans:
        ax.barh(0, (D(b) - D(a)).days, left=D(a).toordinal(), color=c, height=0.6)
        ax.text(D(a).toordinal() + 12, 0, lab, va="center", fontsize=8.6, color=tc, fontweight="bold")
    ax.axvline(D("2025-01-01").toordinal(), color=INK, lw=1.4)
    ticks = [D(f"{y}-01-01").toordinal() for y in (2023, 2024, 2025, 2026)]
    ax.set_xticks(ticks, ["2023", "2024", "2025", "2026"])
    ax.set_yticks([])
    ax.spines["left"].set_visible(False)
    ax.grid(False)
    ax.set_xlim(D("2022-03-15").toordinal(), D("2026-11-20").toordinal())
    save(fig, "timeline")


if __name__ == "__main__":
    facts = {}
    fig_compound()
    facts["rtm"] = fig_rtm()
    facts["reward"] = [(r[0], round(r[1], 1), round(r[2], 1), r[3], round(r[4], 3)) for r in fig_reward_retention()]
    facts["eligible"] = fig_eligible()
    fig_timeline()
    fig_monthly()
    fig_summary()
    fig_promised()
    fig_forest()
    fig_k()
    fig_lambda()
    fig_swap()
    lo, hi, _ = fig_bootstrap()
    facts["bootstrap_reproduced"] = [round(lo, 3), round(hi, 3)]
    facts["bootstrap_pipeline"] = [round(v, 3) for v in met["gap_B_minus_A"]["ci95"]]
    prof = fig_motifs()
    facts["motif_collapse_range"] = [round(prof["collapse_rate"].min(), 4), round(prof["collapse_rate"].max(), 4)]
    (OUT / "facts.json").write_text(json.dumps(facts, indent=1, default=str))
    print(json.dumps(facts, indent=1, default=str))
