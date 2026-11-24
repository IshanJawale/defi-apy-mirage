import { useMemo, useState } from "react";
import { rows, useData, type Columnar, type Gap, type Index, type Metrics, type MonthlyRow, type SummaryRow } from "../data";
import { Card, Chips, HoldoutLocked, Loading, Segmented, SyntheticBanner } from "../components/ui";
import { Scrub } from "../charts/Scrub";
import { CatChart } from "../charts/CatChart";
import { Intervals } from "../charts/Small";
import { apy, d, monthShort, pct, pts, year } from "../format";
import { BLURB, color, NAMES, ORDER, SHORT } from "../theme";
import { MEASURES, type Measure } from "../lib";

const GAPS: [keyof Metrics, string][] = [
  ["gap_B_minus_A", "B − A"], ["gap_B_minus_R2", "B − R2"], ["gap_R2_minus_A", "R2 − A"], ["gap_C_minus_A", "C − A"], ["gap_B_lin_minus_A", "B lin − A"],
];
const WIDTH: Record<string, number> = { B: 2.6, A: 1.8, R2: 1.5 };

export default function Strategies() {
  const idx = useData<Index>("index.json");
  const met = useData<Metrics>("metrics.json");
  const monthlyC = useData<Columnar>("monthly.json");
  const sens = useData<Record<string, Metrics>>("sensitivity.json");
  const lamC = useData<Columnar>("lambda_summary.json");
  const monthly = useMemo(() => rows<MonthlyRow>(monthlyC), [monthlyC]);
  const [k, setK] = useState<number>(30);
  const [measure, setMeasure] = useState<Measure>("mean_yield");
  const [chosen, setChosen] = useState<string[]>(["B", "A", "R2", "C"]);
  const [gapSel, setGapSel] = useState<string[]>(["B − A", "B − R2"]);
  if (idx === undefined || met === undefined) return <Loading h={480} />;
  if (!met) return <><SyntheticBanner /><HoldoutLocked /></>;
  const M = MEASURES[measure];
  const summ = met.summary.filter((r) => r.k === k);
  const present = ORDER.filter((a) => summ.some((r) => r.approach === a));
  const runs: [string, Metrics][] = [["Main result", met], ...Object.entries(sens ?? {}).map(([n, v]) => [
    n === "no_apy_cap" ? "Without the 1,000% APY cap" : n === "min_tvl_10m" ? "Only pools with TVL ≥ $10M" : n.replace(/_/g, " "), v] as [string, Metrics])];
  const series = ORDER.filter((a) => chosen.includes(a)).map((a) => ({
    key: a, label: SHORT[a], color: color(a), width: WIDTH[a] ?? 1.3,
    points: monthly.filter((r) => r.k === k && r.approach === a).sort((x, y) => String(x.decision_date).localeCompare(String(y.decision_date)))
      .map((r) => ({ x: d(String(r.decision_date).slice(0, 10)), y: r[measure] })),
  }));

  return (
    <>
      <SyntheticBanner />
      <section>
        <h1 className="fig xl" style={{ margin: "0 0 12px" }}>Six ways to pick {k} pools</h1>
        <p className="prose" style={{ margin: 0 }}>
          Every approach faced the same {met.holdout_months.length} months and the same pools. Change the list size and the measure;
          move across the chart to read a month.
        </p>
      </section>

      <section>
        <div className="toolbar">
          <Segmented label="List size" options={idx!.k_values} value={k} onChange={setK} format={(v) => `Top ${v}`} />
          <Segmented label="Measure" options={Object.keys(MEASURES) as Measure[]} value={measure} onChange={setMeasure} format={(m) => MEASURES[m].label} />
          <div style={{ marginLeft: "auto" }}><Chips options={present} value={chosen} onChange={setChosen} color={color} format={(a) => SHORT[a]} /></div>
        </div>
        <div style={{ marginTop: 24 }}>
          {monthlyC === undefined ? <Loading h={400} /> : (
            <Scrub series={series} height={400} focus="B" tooltip yFormat={M.axis} vFormat={M.fmt} xFormat={(x) => `${monthShort(x)} ${year(x).slice(2)}`}
              zero={measure !== "precision_at_k"} />
          )}
        </div>
        <div className="source">From reports/tables/monthly.csv</div>
      </section>

      <Card level={2} title={`Every approach, top ${k}`} sub="Averaged over the held-out months" source={["reports/tables/summary.csv"]}>
        <table className="table fixed">
          <colgroup><col /><col style={{ width: 120 }} /><col style={{ width: 90 }} /><col style={{ width: 100 }} /><col style={{ width: 100 }} /><col style={{ width: 120 }} /></colgroup>
          <thead><tr><th>Approach</th><th className="r">Paid</th><th className="r" title="Standard deviation across months">Spread</th>
            <th className="r">Precision@{k}</th><th className="r" title="TVL fell below half its level at t, or the pool died, within 30 days">Collapsed</th>
            <th className="r" title="Sensitivity: TVL below half at day 30 only">At day 30</th></tr></thead>
          <tbody>
            {present.map((a) => {
              const r = summ.find((s) => s.approach === a) as SummaryRow;
              const base = summ.find((s) => s.approach === "A");
              const dl = base && a !== "A" ? r.mean_yield - base.mean_yield : null;
              return (
                <tr key={a}>
                  <td><div className="pool-cell"><span className="swatch" style={{ background: color(a), width: 16 }} />
                    <div style={{ minWidth: 0 }}><div className="t">{NAMES[a]}</div><div className="s">{BLURB[a]}</div></div></div></td>
                  <td className="r"><div style={{ fontWeight: 600 }}>{apy(r.mean_yield)}</div>
                    {dl != null && <div className={`delta ${dl > 0 ? "up" : dl < 0 ? "down" : ""}`} style={{ fontSize: 12.5 }}>{pts(dl)} vs A</div>}</td>
                  <td className="r">{r.sd_yield.toFixed(1)}</td>
                  <td className="r">{pct(r.precision_at_k, 1)}</td>
                  <td className="r">{pct(r.collapse_share, 1)}</td>
                  <td className="r">{pct(r.collapse_share_end, 1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <div className="grid g-main" style={{ alignItems: "start", gap: 56 }}>
        <Card level={2} title="Each gap, with its 95% interval"
          sub="A pair faces the same months, so the market's shared move cancels. The two sensitivity runs use the same lock and choices; they sit beside the main result and never replace it."
          right={<Chips options={GAPS.map((g) => g[1])} value={gapSel} onChange={setGapSel} />}
          source={["reports/metrics.json", "reports/sensitivity/*/metrics.json"]}>
          <Intervals format={(v) => pts(v, 1)} groups={GAPS.filter(([, l]) => gapSel.includes(l)).map(([key, label]) => ({
            title: label,
            rows: runs.filter(([, r]) => r[key]).map(([run, r], i) => {
              const g = r[key] as Gap;
              return { label: run, mean: g.mean, lo: g.ci95[0], hi: g.ci95[1], color: i === 0 ? "var(--s-B)" : "var(--dim)" };
            }),
          }))} />
        </Card>
        <Card level={2} title="Does list size matter?" sub={`${M.label}, averaged over the holdout`} source={["reports/tables/summary.csv"]}>
          <CatChart xs={idx!.k_values} xLabel="List size" highlight={k} yFormat={M.axis} height={300}
            series={ORDER.filter((a) => chosen.includes(a)).map((a) => ({ key: a, label: SHORT[a], color: color(a),
              values: idx!.k_values.map((kk) => met.summary.find((r) => r.k === kk && r.approach === a)?.[measure] ?? null) }))} />
        </Card>
      </div>

      {lamC && <LambdaDial lam={rows(lamC)} locked={met.selection.lambda} k={met.main_k} />}
    </>
  );
}

function LambdaDial({ lam, locked, k }: { lam: (SummaryRow & { lambda: number })[]; locked: number; k: number }) {
  const grid = [...new Set(lam.map((r) => r.lambda))].sort((a, b) => a - b);
  const [i, setI] = useState(Math.max(0, grid.indexOf(locked)));
  const cur = lam.find((r) => r.lambda === grid[i])!, base = lam.find((r) => r.lambda === locked)!;
  const row = (label: string, v: string, dlt: number, good: boolean, unit: string) => (
    <div>
      <div className="label">{label}</div>
      <div className="fig m" style={{ marginTop: 8 }}>{v}</div>
      <div className={`small ${dlt === 0 ? "" : good ? "up" : "down"}`} style={{ marginTop: 6 }}>{dlt === 0 ? "as locked" : `${pts(dlt, 2)} ${unit} against the locked λ`}</div>
    </div>
  );
  return (
    <Card level={2} title="The yield–risk dial"
      sub={`B's score is predicted yield minus λ times the predicted chance of collapse. λ = ${locked} was locked on 2024. The other settings were never used to choose anything; drag to see what the dial does.`}
      source={["reports/tables/lambda_summary.csv"]}>
      <div className="split" style={{ alignItems: "center" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
            <span className="label">λ, APY points per unit of collapse probability</span>
            <span style={{ fontWeight: 650 }}>λ = {grid[i]}{grid[i] === locked ? ", locked" : ""}</span>
          </div>
          <input type="range" min={0} max={grid.length - 1} step={1} value={i} onChange={(e) => setI(+e.target.value)} aria-label="lambda" />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--slate)" }}>{grid.map((g) => <span key={g}>{g}</span>)}</div>
          <div className="trio" style={{ marginTop: 28, gap: 24 }}>
            {row("Paid", apy(cur.mean_yield), cur.mean_yield - base.mean_yield, cur.mean_yield >= base.mean_yield, "points")}
            {row(`Precision@${k}`, pct(cur.precision_at_k, 1), (cur.precision_at_k - base.precision_at_k) * 100, cur.precision_at_k >= base.precision_at_k, "pp")}
            {row("Collapsed", pct(cur.collapse_share, 1), (cur.collapse_share - base.collapse_share) * 100, cur.collapse_share <= base.collapse_share, "pp")}
          </div>
        </div>
        <div className="grid g2" style={{ gap: 24 }}>
          <div><div className="label">Paid</div>
            <CatChart xs={grid} xLabel="λ" highlight={grid[i]} yFormat={(v) => `${v.toFixed(1)}%`} height={210}
              series={[{ key: "y", label: "Paid", color: "var(--s-B)", values: grid.map((g) => lam.find((r) => r.lambda === g)!.mean_yield) }]} /></div>
          <div><div className="label">Collapsed</div>
            <CatChart xs={grid} xLabel="λ" highlight={grid[i]} yFormat={(v) => `${(v * 100).toFixed(1)}%`} height={210}
              series={[{ key: "c", label: "Collapsed", color: "var(--down)", values: grid.map((g) => lam.find((r) => r.lambda === g)!.collapse_share) }]} /></div>
        </div>
      </div>
    </Card>
  );
}
