import { useMemo, useState } from "react";
import { rows, useData, type Columnar, type Gap, type Index, type Metrics, type MonthlyRow, type SummaryRow } from "../data";
import { Card, Chips, HoldoutLocked, Loading, Segmented, Stat, SyntheticBanner } from "../components/ui";
import { LineChart } from "../charts/LineChart";
import { CatChart } from "../charts/CatChart";
import { Intervals } from "../charts/Small";
import { apy, month, monthShort, pct, pts, tone, year } from "../format";
import { BLURB, color, NAMES, ORDER, SHORT } from "../theme";
import { MEASURES, seriesFor, type Measure } from "../lib";

const GAPS: [keyof Metrics, string][] = [
  ["gap_B_minus_A", "B − A"], ["gap_B_minus_R2", "B − R2"], ["gap_R2_minus_A", "R2 − A"], ["gap_C_minus_A", "C − A"], ["gap_B_lin_minus_A", "B lin − A"],
];

export default function Strategies() {
  const idx = useData<Index>("index.json");
  const met = useData<Metrics>("metrics.json");
  const monthlyC = useData<Columnar>("monthly.json");
  const sens = useData<Record<string, Metrics>>("sensitivity.json");
  const lamC = useData<Columnar>("lambda_summary.json");
  const monthly = useMemo(() => rows<MonthlyRow>(monthlyC), [monthlyC]);
  const [k, setK] = useState<number>(30);
  const [measure, setMeasure] = useState<Measure>("mean_yield");
  const [chosen, setChosen] = useState<string[]>(["A", "R2", "B", "C"]);
  const [gapSel, setGapSel] = useState<string[]>(["B − A", "B − R2"]);
  if (idx === undefined || met === undefined) return <Loading h={420} />;
  if (!met) return <><SyntheticBanner /><HoldoutLocked /></>;
  const M = MEASURES[measure];
  const summ = met.summary.filter((r) => r.k === k);
  const present = ORDER.filter((a) => summ.some((r) => r.approach === a));
  const runs: [string, Metrics][] = [["Main (locked)", met], ...Object.entries(sens ?? {}).map(([n, v]) => [n.replace(/_/g, " "), v] as [string, Metrics])];

  return (
    <>
      <SyntheticBanner />
      <div className="card fade-in" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", padding: "14px 18px" }}>
        <span className="stat-label">List size</span>
        <Segmented options={idx!.k_values} value={k} onChange={setK} format={(v) => `K = ${v}`} />
        <span className="stat-label" style={{ marginLeft: 8 }}>Measure</span>
        <Segmented options={Object.keys(MEASURES) as Measure[]} value={measure} onChange={setMeasure} format={(m) => MEASURES[m].label} />
        <div style={{ marginLeft: "auto" }}><Chips options={present} value={chosen} onChange={setChosen} color={color} format={(a) => SHORT[a]} /></div>
      </div>

      <Card plain title={`${M.label} of each top-${k} list, by holdout month`} source={["reports/tables/monthly.csv"]}>
        {monthlyC === undefined ? <Loading h={360} /> : (
          <LineChart series={seriesFor(monthly, k, measure, chosen)} height={360} area={chosen.includes("B") ? "B" : undefined}
            xFormat={(x) => `${monthShort(x)} ${year(x).slice(2)}`} yFormat={M.axis} tooltipTitle={(x) => month(x)} />
        )}
      </Card>

      <div className="grid g-main">
        <Card title={`Every approach at K = ${k}`} sub="Averaged over the holdout months" flush source={["reports/tables/summary.csv"]}>
          <div className="scroll">
            <table className="table fixed">
              <colgroup><col /><col style={{ width: 100 }} /><col style={{ width: 62 }} /><col style={{ width: 78 }} /><col style={{ width: 88 }} /><col style={{ width: 96 }} /></colgroup>
              <thead><tr>
                <th style={{ paddingLeft: 22 }}>Approach</th><th className="r">Realised APY</th><th className="r" title="Standard deviation across months">SD</th>
                <th className="r">P@{k}</th><th className="r" title="TVL below half its level at t at any point, or the pool died">Collapsed</th>
                <th className="r" style={{ paddingRight: 22 }} title="Sensitivity: TVL below half at day 30">At day 30</th>
              </tr></thead>
              <tbody>
                {present.map((a) => {
                  const r = summ.find((s) => s.approach === a) as SummaryRow;
                  const base = summ.find((s) => s.approach === "A");
                  const dl = base && a !== "A" ? r.mean_yield - base.mean_yield : null;
                  return (
                    <tr key={a} title={BLURB[a]}>
                      <td style={{ paddingLeft: 22 }}><div className="pool-cell">
                        <span className="swatch" style={{ background: color(a), width: 12, height: 12 }} />
                        <div><div className="t">{NAMES[a]}</div><div className="s">{BLURB[a]}</div></div></div></td>
                      <td className="r"><b>{apy(r.mean_yield)}</b>{dl != null && <div><span className={`pill ${tone(dl)}`}>{pts(dl)}</span></div>}</td>
                      <td className="r">{r.sd_yield.toFixed(1)}</td>
                      <td className="r">{pct(r.precision_at_k, 1)}</td>
                      <td className="r">{pct(r.collapse_share, 1)}</td>
                      <td className="r" style={{ paddingRight: 22 }}>{pct(r.collapse_share_end, 1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Sensitivity to K" sub={`${M.label}, averaged over the holdout`} source={["reports/tables/summary.csv"]}>
          <CatChart xs={idx!.k_values} xLabel="K, list size" highlight={k} yFormat={M.axis}
            series={ORDER.filter((a) => chosen.includes(a)).map((a) => ({ key: a, label: SHORT[a], color: color(a),
              values: idx!.k_values.map((kk) => met.summary.find((r) => r.k === kk && r.approach === a)?.[measure] ?? null) }))} height={300} />
        </Card>
      </div>

      <Card title={`Paired monthly gaps, top ${met.main_k}, with 95% bootstrap intervals`}
        sub="Each pair faces the same months, so the shared market move cancels. Sensitivity runs use the same lock and choices and never replace the main result."
        right={<Chips options={GAPS.map((g) => g[1])} value={gapSel} onChange={setGapSel} />}
        source={["reports/metrics.json", "reports/sensitivity/*/metrics.json"]}>
        <Intervals format={(v) => pts(v, 1)} groups={GAPS.filter(([, l]) => gapSel.includes(l)).map(([key, label]) => ({
          title: label,
          rows: runs.filter(([, r]) => r[key]).map(([run, r], i) => {
            const g = r[key] as Gap;
            return { label: run, mean: g.mean, lo: g.ci95[0], hi: g.ci95[1], color: i === 0 ? "var(--s-B)" : "var(--slate)" };
          }),
        }))} />
        <div className="card-sub" style={{ marginTop: 4 }}>
          <b>no apy cap</b>: everything rebuilt without the 1,000% APY cap. <b>min tvl 10m</b>: only pools that could absorb a real deposit (TVL ≥ $10M).
        </div>
      </Card>

      {lamC && <LambdaDial lam={rows(lamC)} locked={met.selection.lambda} k={met.main_k} />}
    </>
  );
}

function LambdaDial({ lam, locked, k }: { lam: (SummaryRow & { lambda: number })[]; locked: number; k: number }) {
  const grid = [...new Set(lam.map((r) => r.lambda))].sort((a, b) => a - b);
  const [i, setI] = useState(Math.max(0, grid.indexOf(locked)));
  const cur = lam.find((r) => r.lambda === grid[i])!, base = lam.find((r) => r.lambda === locked)!;
  return (
    <Card title="The yield–risk dial: B's top 30 under every λ in the grid"
      sub={`Score = predicted yield − λ × P(collapse). λ = ${locked} is locked (chosen on 2024). Other values were never used to choose anything; they only show what the dial does.`}
      source={["reports/tables/lambda_summary.csv"]}>
      <div className="grid g-main" style={{ alignItems: "center" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span className="stat-label">λ, APY points per unit collapse probability</span>
            <span className="pill accent">λ = {grid[i]}{grid[i] === locked ? ", locked" : ""}</span>
          </div>
          <input type="range" min={0} max={grid.length - 1} step={1} value={i} onChange={(e) => setI(+e.target.value)} aria-label="lambda" />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--slate)" }}>{grid.map((g) => <span key={g}>{g}</span>)}</div>
          <div className="grid g3" style={{ marginTop: 18, gap: 14 }}>
            <Stat label="Realised APY" value={apy(cur.mean_yield)} delta={{ text: `${pts(cur.mean_yield - base.mean_yield, 2)} vs locked`, tone: tone(cur.mean_yield - base.mean_yield) }} />
            <Stat label={`Precision@${k}`} value={pct(cur.precision_at_k, 1)} delta={{ text: `${pts((cur.precision_at_k - base.precision_at_k) * 100, 1)} pp`, tone: tone(cur.precision_at_k - base.precision_at_k) }} />
            <Stat label="Collapse share" value={pct(cur.collapse_share, 1)} delta={{ text: `${pts((cur.collapse_share - base.collapse_share) * 100, 1)} pp`, tone: tone(base.collapse_share - cur.collapse_share) }} />
          </div>
        </div>
        <div className="grid g2" style={{ gap: 12 }}>
          <div><div className="stat-label">Realised APY</div>
            <CatChart xs={grid} xLabel="λ" highlight={grid[i]} yFormat={(v) => `${v.toFixed(1)}%`} height={200}
              series={[{ key: "y", label: "Realised APY", color: "var(--s-B)", values: grid.map((g) => lam.find((r) => r.lambda === g)!.mean_yield) }]} /></div>
          <div><div className="stat-label">Collapse share</div>
            <CatChart xs={grid} xLabel="λ" highlight={grid[i]} yFormat={(v) => `${(v * 100).toFixed(1)}%`} height={200}
              series={[{ key: "c", label: "Collapse share", color: "var(--down)", values: grid.map((g) => lam.find((r) => r.lambda === g)!.collapse_share) }]} /></div>
        </div>
      </div>
    </Card>
  );
}
