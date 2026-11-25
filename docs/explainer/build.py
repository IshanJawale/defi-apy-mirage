"""Build the explainer PDF: docs/Picking-Where-to-Deposit-Explained.pdf

    .venv/Scripts/python docs/explainer/make_figures.py     # charts from the pipeline's outputs
    .venv/Scripts/python docs/explainer/build.py            # assemble the HTML and print it with Chrome

Every result number in the text is a {{placeholder}} filled from reports/ and data/ here, never typed by hand.
A placeholder that is not defined stops the build.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import polars as pl

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REP = ROOT / "reports"
FIG = HERE / "figures"
OUT_HTML = HERE / "explainer.html"
OUT_PDF = ROOT / "docs" / "Picking-Where-to-Deposit-Explained.pdf"
CHROME = [r"C:\Program Files\Google\Chrome\Application\chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          "google-chrome", "chromium"]

met = json.loads((REP / "metrics.json").read_text())
sel = json.loads((REP / "selection.json").read_text())
sens = {p.parent.name: json.loads(p.read_text()) for p in sorted((REP / "sensitivity").glob("*/metrics.json"))}
manifest = json.loads((ROOT / "data" / "frozen" / "MANIFEST.json").read_text())
bench = json.loads((ROOT / "data" / "work" / "frozen" / "motif_benchmark.json").read_text())
minfo = json.loads((ROOT / "data" / "work" / "frozen" / "motifs_info.json").read_text())
facts = json.loads((FIG / "facts.json").read_text())
panel = pl.read_parquet(ROOT / "data" / "work" / "frozen" / "panel.parquet")

V: dict[str, str] = {}
f1 = lambda x: f"{x:,.1f}"
f2 = lambda x: f"{x:,.2f}"
pc = lambda x, d=1: f"{x * 100:.{d}f}%"
sg = lambda x, d=2: f"{'+' if x > 0 else '−' if x < 0 else ''}{abs(x):,.{d}f}"


def summ(m, k, a):
    return next(r for r in m["summary"] if r["k"] == k and r["approach"] == a)


K = met["main_k"]
for a in ["A", "B", "C", "R1", "R2", "B_lin"]:
    s = summ(met, K, a)
    t = a.replace("_", "")
    V[f"{t}_y"] = f1(s["mean_yield"]) + "%"
    V[f"{t}_coll"] = pc(s["collapse_share"])
    V[f"{t}_coll_end"] = pc(s["collapse_share_end"])
    V[f"{t}_prec"] = pc(s["precision_at_k"])
    V[f"{t}_sd"] = f1(s["sd_yield"])
    V[f"{t}_head"] = f1(s["mean_headline"]) + "%"
    V[f"{t}_kept"] = f"{s['mean_yield'] / s['mean_headline'] * 100:.0f}%" if s["mean_headline"] else "–"
    for k in (10, 50):
        V[f"{t}_y{k}"] = f1(summ(met, k, a)["mean_yield"]) + "%"
        V[f"{t}_coll{k}"] = pc(summ(met, k, a)["collapse_share"])
for key, tag in [("gap_B_minus_A", "BA"), ("gap_B_minus_R2", "BR2"), ("gap_R2_minus_A", "R2A"), ("gap_C_minus_A", "CA"), ("gap_B_lin_minus_A", "BlinA")]:
    g = met[key]
    V[f"g{tag}"] = sg(g["mean"])
    V[f"g{tag}_lo"], V[f"g{tag}_hi"] = sg(g["ci95"][0]), sg(g["ci95"][1])
    V[f"g{tag}_won"] = f"{g['months_won']} of {g['months']}"
    V[f"g{tag}_p"] = f"{g['wilcoxon_p']:.2g}" if g["wilcoxon_p"] is not None else "–"
    for y, v in g["by_year"].items():
        V[f"g{tag}_{y}"] = sg(v)
    for nm, sm in sens.items():
        if key in sm:
            gg = sm[key]
            V[f"s_{nm}_g{tag}"] = sg(gg["mean"])
            V[f"s_{nm}_g{tag}_lo"], V[f"s_{nm}_g{tag}_hi"] = sg(gg["ci95"][0]), sg(gg["ci95"][1])
            V[f"s_{nm}_g{tag}_won"] = f"{gg['months_won']} of {gg['months']}"
for nm, sm in sens.items():
    for a in ["A", "B", "C", "R2", "B_lin"]:
        s = summ(sm, K, a)
        V[f"s_{nm}_{a.replace('_', '')}_y"] = f1(s["mean_yield"]) + "%"
        V[f"s_{nm}_{a.replace('_', '')}_coll"] = pc(s["collapse_share"])

pm = met["gap_B_minus_A"]["per_month"]
best = max(pm, key=pm.get); worst = min(pm, key=pm.get)
V["best_month"], V["best_gap"] = best[:7], sg(pm[best])
V["worst_month"], V["worst_gap"] = worst[:7], sg(pm[worst])
V["months_neg"] = str(sum(1 for v in pm.values() if v < 0))
V["n_months"] = str(len(met["holdout_months"]))
V["jaccard"] = f2(met["jaccard_A_B_mean"])
V["jaccard_pct"] = f"{met['jaccard_A_B_mean'] * 100:.0f}%"
d, ad = met["dropped_from_A"], met["added_by_B"]
V.update(drop_n=f"{d['pools']}", drop_y=f1(d["mean_yield"]) + "%", drop_c=pc(d["collapse_share"]),
         add_n=f"{ad['pools']}", add_y=f1(ad["mean_yield"]) + "%", add_c=pc(ad["collapse_share"]))
comp = {c["approach"]: c for c in met["composition"]}
for a, c in comp.items():
    V[f"comp_{a}_head"] = f"{c['median_headline_apy']:.0f}%"
    V[f"comp_{a}_tvl"] = f"${c['median_tvl_usd'] / 1e6:.1f}M"
    V[f"comp_{a}_stable"] = pc(c["stablecoin_share"])
    V[f"comp_{a}_reward"] = pc(c["median_reward_share"], 0)
    V[f"comp_{a}_chains"] = ", ".join(c["top_chains"])
st = met["STAMP"]
V.update(lock=st["lock_sha256"], lock6=st["lock_sha256"][:12], scored_at=st["scored_at"][:16].replace("T", " ") + " UTC")

# validation (2024)
fs = sel["feature_sets"]
at = lambda t, l: next(v for k, v in t.items() if float(k) == l)
wo, wi = fs["without_motifs"], fs["with_motifs"]
V.update(val_B_y=f1(wo["validation_mean_yield"]) + "%", val_B_prec=pc(wo["validation_precision_at_k"]),
         val_B_good=str(round(wo["validation_precision_at_k"] * 360)), val_Bm_good=str(round(wi["validation_precision_at_k"] * 360)),
         val_Bm_y=f1(wi["validation_mean_yield"]) + "%", val_B_coll=pc(at(wo["lambda_table"], wo["lambda"])["collapse_share"]),
         lam=f"{wo['lambda']:g}", lam_lin=f"{sel['linear']['lambda']:g}",
         reg_leaves=str(wo["regressor"]["num_leaves"]), reg_min=str(wo["regressor"]["min_data_in_leaf"]),
         clf_leaves=str(wo["classifier"]["num_leaves"]), clf_min=str(wo["classifier"]["min_data_in_leaf"]),
         rho=f"{wo['regressor']['spearman']:.3f}", rho_lin=f"{sel['linear']['spearman']:.3f}", logloss=f"{wo['classifier']['log_loss']:.3f}",
         val_B_lam0=f1(at(wo["lambda_table"], 0)["mean_yield"]) + "%", val_B_lam0_coll=pc(at(wo["lambda_table"], 0)["collapse_share"]),
         val_B_lam0_good=str(round(at(wo["lambda_table"], 0)["precision_at_k"] * 360)))
rv = {r["approach"]: r for r in sel["rules_on_validation"] if r["k"] == K}
for a, r in rv.items():
    V[f"val_{a}_y"] = f1(r["mean_yield"]) + "%"
    V[f"val_{a}_coll"] = pc(r["collapse_share"])
    V[f"val_{a}_prec"] = pc(r["precision_at_k"])
    V[f"val_{a}_head"] = f1(r["mean_headline"]) + "%"
V["val_gap"] = sg(wo["validation_mean_yield"] - rv["A"]["mean_yield"])

# data and motifs
V.update(pools_listed=f"{manifest['pools_listed']:,}", pools_hist=f"{manifest['pools_with_history']:,}", daily_rows=f"{manifest['daily_rows']:,}",
         first_date=manifest["first_date"], last_date=manifest["last_date"], snapshot=manifest["snapshot_date"],
         ended=f"{manifest['pools_whose_history_ended']:,}", fetched=manifest["fetched_at"][:10])
e = facts["eligible"]
V.update(panel_rows=f"{e['rows']:,}", dates=str(e["dates"]), first_dec=e["first"], first_n=str(e["first_n"]), last_n=f"{e['last_n']:,}")
po = panel.filter(pl.col("y_yield").is_not_null())
V.update(base_collapse=pc(po["y_collapse"].cast(pl.Float64).mean()), base_good=pc(po["y_good"].cast(pl.Float64).mean()),
         med_yield=f"{po['y_yield'].median():.2f}%", med_apy=f"{po['apy_now'].median():.2f}%",
         p99_apy=f"{po['apy_now'].quantile(0.99):.0f}%", capped_rows=f"{po.filter(pl.col('apy_capped_days') > 0).height:,}",
         n_pools_panel=f"{po['pool_id'].n_unique():,}", n_chains=str(po["chain"].n_unique()), n_projects=str(po["project"].n_unique()),
         stable_share=pc(po["stablecoin"].cast(pl.Float64).mean(), 0),
         ho_rows=f"{po.filter(pl.col('decision_date') >= pl.date(2025, 1, 1)).height:,}",
         eth_rows=f"{po.filter(pl.col('chain') == 'Ethereum').height:,}")
V.update(rtm_adv=f"{facts['rtm']['top_adv']:.1f}%", rtm_paid=f"{facts['rtm']['top_paid']:.1f}%",
         rtm_kept=f"{facts['rtm']['top_paid'] / facts['rtm']['top_adv'] * 100:.0f}%")
V.update(bench_rows=f"{bench['rows']:,}", em_s=f"{bench['e_means']['seconds']:.2f}", em_mse=f"{bench['e_means']['test_mse']:.3f}",
         ll_s=f"{bench['lloyd_25_iter']['seconds']:.2f}", ll_mse=f"{bench['lloyd_25_iter']['test_mse']:.3f}",
         em_epochs=str(bench["e_means"]["epochs"]), cb_val_rows=f"{minfo['val']['fit_rows']:,}", cb_ho_rows=f"{minfo['ho']['fit_rows']:,}",
         motif_lo=pc(facts["motif_collapse_range"][0]), motif_hi=pc(facts["motif_collapse_range"][1]))
x = np.array([pm[m] for m in met["holdout_months"]])
V["gap_sd"] = f2(x.std(ddof=1))
V["gap_se"] = f2(x.std(ddof=1) / np.sqrt(len(x)))
rw = {r[0]: r for r in facts["reward"]}
for lab, key in [("0%", "r0"), ("0–25%", "r25"), ("25–50%", "r50"), ("50–75%", "r75"), ("75–100%", "r100")]:
    if lab in rw:
        V[f"{key}_adv"], V[f"{key}_paid"], V[f"{key}_n"] = f"{rw[lab][1]:.0f}%", f"{rw[lab][2]:.0f}%", f"{rw[lab][3]:,}"
        V[f"{key}_kept"] = f"{rw[lab][2] / rw[lab][1] * 100:.0f}%"


# holdout λ illustration (only the locked λ is a result)
lam_rows = pl.read_csv(REP / "tables" / "lambda_summary.csv").filter(pl.col("k") == K).sort("lambda")
V["lambda_table"] = "".join(
    f"<tr{' class=hl' if r['lambda'] == wo['lambda'] else ''}><td>λ = {r['lambda']:g}{' (locked)' if r['lambda'] == wo['lambda'] else ''}</td>"
    f"<td class=r>{r['mean_yield']:.2f}%</td><td class=r>{r['collapse_share'] * 100:.1f}%</td><td class=r>{r['precision_at_k'] * 100:.1f}%</td></tr>"
    for r in lam_rows.iter_rows(named=True))

# month-by-month table (top 30)
mt = pl.read_csv(REP / "tables" / "monthly.csv", try_parse_dates=True).filter(pl.col("k") == K)
def mval(d, a, col="mean_yield"):
    s = mt.filter((pl.col("decision_date").cast(pl.String).str.slice(0, 10) == d) & (pl.col("approach") == a))
    return s[col][0] if s.height else None
rows_html = []
for d in met["holdout_months"]:
    b, a, r2, bl = mval(d, "B"), mval(d, "A"), mval(d, "R2"), mval(d, "B_lin")
    g = pm[d]
    rows_html.append(f"<tr><td>{d[:7]}</td><td class=r>{a:.1f}%</td><td class=r>{b:.1f}%</td><td class=r>{bl:.1f}%</td><td class=r>{r2:.1f}%</td>"
                     f"<td class='r {'up' if g > 0 else 'down'}'>{sg(g)}</td><td class=r>{mval(d, 'A', 'collapse_share') * 100:.0f}%</td>"
                     f"<td class=r>{mval(d, 'B', 'collapse_share') * 100:.0f}%</td></tr>")
V["monthly_table"] = "".join(rows_html)

# all summary rows at every K
V["summary_table"] = "".join(
    f"<tr><td>{k}</td><td>{r['approach'].replace('_', ' ')}</td><td class=r>{r['mean_yield']:.2f}%</td><td class=r>{r['sd_yield']:.1f}</td>"
    f"<td class=r>{r['mean_headline']:.1f}%</td><td class=r>{r['precision_at_k'] * 100:.1f}%</td><td class=r>{r['collapse_share'] * 100:.1f}%</td>"
    f"<td class=r>{r['collapse_share_end'] * 100:.1f}%</td></tr>"
    for k in (10, 30, 50) for r in sorted((x for x in met["summary"] if x["k"] == k), key=lambda x: ["B", "B_lin", "A", "C", "R2", "R1"].index(x["approach"])))

# dashboard screenshots (captured from the running dashboard; see Part VI)
V["SHOT_CLOUD"] = (FIG / "shot_cloud.png").as_uri()
V["SHOT_MOTIF"] = (FIG / "shot_motif.png").as_uri()

# ------------------------------------------------------------------------------------------------ assemble
def svg(name: str) -> str:
    s = (FIG / f"{name}.svg").read_text(encoding="utf-8")
    s = s[s.index("<svg"):]
    return re.sub(r'(<svg[^>]*?) width="[^"]+" height="[^"]+"', r'\1', s, count=1)


def fill(text: str) -> str:
    def rep(m):
        k = m.group(1)
        if k.startswith("fig:"):
            return svg(k[4:])
        if k.startswith("ref:"):
            return m.group(0)  # resolved after the headings are numbered
        if k not in V:
            sys.exit(f"undefined placeholder {{{{{k}}}}}")
        return V[k]
    return re.sub(r"\{\{([A-Za-z0-9_:\-]+)\}\}", rep, text)


chapters = sorted((HERE / "chapters").glob("*.html"))
body = "\n".join(c.read_text(encoding="utf-8") for c in chapters)
body = fill(body)

# table of contents from the h1/h2 headings (anchors are added here)
toc, n1, n2, refs = [], 0, 0, {}
def anchor(m):
    global n1, n2
    lvl, attrs, title = m.group(1), m.group(2), m.group(3)
    if "data-notoc" in attrs:
        return m.group(0)
    if lvl == "1":
        n1 += 1; n2 = 0; num = f"{n1}"
    else:
        n2 += 1; num = f"{n1}.{n2}"
    aid = f"s{num.replace('.', '-')}"
    km = re.search(r'data-key="([^"]+)"', attrs)
    if km:
        refs[km.group(1)] = (num, aid)
    toc.append((lvl, num, re.sub("<[^>]+>", "", title), aid))
    return f'<h{lvl} id="{aid}"{attrs}><span class="num">{num}</span>{title}</h{lvl}>'
# part dividers and headings in document order, so the contents group chapters under their part
PART = r'<div class="pk">[^<]*</div>\s*<div class="pt">[^<]*</div>'
out = []
for piece in re.split(rf"({PART}|<h[12][^>]*>.*?</h[12]>)", body, flags=re.S):
    pm_ = re.match(r'<div class="pk">([^<]*)</div>\s*<div class="pt">([^<]*)</div>', piece)
    if pm_:
        toc.append(("p", pm_.group(1), pm_.group(2), ""))
        out.append(piece)
    elif piece.startswith("<h1") or piece.startswith("<h2"):
        out.append(re.sub(r"<h([12])([^>]*)>(.*?)</h\1>", anchor, piece, flags=re.S))
    else:
        out.append(piece)
body = "".join(out)
toc_html = "<nav class='toc'><h1 data-notoc>Contents</h1><ol>" + "".join(
    (f"<li class='lp'>{num} · {t}</li>" if lvl == "p" else f"<li class='l{lvl}'><a href='#{aid}'><span class='tn'>{num}</span>{t}</a></li>")
    for lvl, num, t, aid in toc) + "</ol></nav>"
body = body.replace("<!--TOC-->", toc_html)
def ref(m):
    k = m.group(1)
    if k not in refs:
        sys.exit(f"undefined reference {{{{ref:{k}}}}}")
    num, aid = refs[k]
    return f'<a class="xref" href="#{aid}">{"Chapter" if "." not in num else "Section"} {num}</a>'
body = re.sub(r"\{\{ref:([A-Za-z0-9_\-]+)\}\}", ref, body)

fonts = (ROOT / "dashboard" / "node_modules" / "@fontsource-variable").as_uri()
css = (HERE / "style.css").read_text(encoding="utf-8").replace("{{FONTS}}", fonts)
html = f"<!doctype html><html lang='en'><head><meta charset='utf-8'><title>Picking Where to Deposit — the whole project, explained</title><style>{css}</style></head><body>{body}</body></html>"
OUT_HTML.write_text(html, encoding="utf-8")
print("wrote", OUT_HTML, f"({len(V)} values, {len(toc)} headings)")

chrome = next((c for c in CHROME if Path(c).exists()), None)
if not chrome:
    sys.exit("Chrome not found: open explainer.html in a browser and print to PDF")
subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--virtual-time-budget=15000",
                f"--print-to-pdf={OUT_PDF}", OUT_HTML.as_uri()], check=True, capture_output=True)
print("wrote", OUT_PDF)
