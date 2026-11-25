import { useMemo, useState } from "react";
import { useIndex, useLambdaSummary, useMetrics, useMonthly, useSensitivity } from "../data/hooks";
import { GAPS, measureSeries, monthlyIndex, sensitivityName, summaryAt } from "../data/selectors";
import type { Gap, Index, LambdaSummaryRow, Metrics, MonthlyRow, SummaryRow } from "../data/types";
import { BLURB, color, ORDER, SHORT, seriesStyle } from "../domain/approaches";
import { apy, monthTick, month, pct, pts } from "../domain/format";
import { MEASURES, type Measure } from "../domain/measures";
import { TimeSeries } from "../charts/TimeSeries";
import { IntervalPlot, type IntervalRow } from "../charts/IntervalPlot";
import { CategoryLines } from "../charts/CategoryLines";
import { PageHead, Section } from "../ui/Section";
import { Figure, Ledger } from "../ui/Ledger";
import { Segmented, Slider, ToggleGroup } from "../ui/controls";
import { ApproachKey, tableCss as t } from "../ui/misc";
import { HoldoutLocked, Skeleton } from "../ui/states";
import l from "./layout.module.css";

const pctDec = (v: number, dec: number) => `${(v * 100).toFixed(Math.max(0, dec - 2))}%`;

export default function Robustness() {
  const idx = useIndex(), met = useMetrics(), monthly = useMonthly(), sens = useSensitivity(), lam = useLambdaSummary();
  if (idx === undefined || met === undefined) return <div className={l.page}><Skeleton h={120} /><Skeleton h={480} /></div>;
  return (
    <div className={l.page}>
      <PageHead label="Robustness, Sensitivity Runs" title="Does It Survive Other Choices?"
        lede="Every approach faced the same months and the same pools. Change the list size and the measure; the sensitivity runs sit beside the main result and never replace it." />
      {!met || !idx ? <HoldoutLocked /> : <Body idx={idx} met={met} monthly={monthly ?? null} sens={sens ?? {}} lam={lam ?? null} />}
    </div>
  );
}

function Body({ idx, met, monthly, sens, lam }: { idx: Index; met: Metrics; monthly: MonthlyRow[] | null; sens: Record<string, Metrics>; lam: LambdaSummaryRow[] | null }) {
  const [k, setK] = useState(met.main_k);
  const [measure, setMeasure] = useState<Measure>("mean_yield");
  const [chosen, setChosen] = useState<string[]>(["B", "A", "R2", "C"]);
  const M = MEASURES[measure];
  const sk = useMemo(() => summaryAt(met.summary, k), [met, k]);
  const present = ORDER.filter((a) => sk[a]);
  const index = useMemo(() => monthlyIndex(monthly ?? [], k), [monthly, k]);
  const series = useMemo(() => measureSeries(index, met.holdout_months, chosen, measure).map((s) => ({ ...s, ...seriesStyle(s.key), label: SHORT[s.key] })), [index, met, chosen, measure]);

  return (
    <>
      <div className={l.controlBar} role="toolbar" aria-label="Robustness controls">
        <Segmented label="List size" showLabel options={idx.k_values} value={k} onChange={setK} format={(v) => `Top ${v}`} />
        <Segmented label="Measure" showLabel options={Object.keys(MEASURES) as Measure[]} value={measure} onChange={setMeasure} format={(m) => MEASURES[m].label} />
        <ToggleGroup label="Approaches" options={present} value={chosen} onChange={setChosen} color={color} dash={(a) => seriesStyle(a).dash} format={(a) => SHORT[a]} />
      </div>

      <Section eyebrow="Over time" title={`${M.label} of each top-${k} list, month by month`} source={["reports/tables/monthly.csv"]}>
        {monthly === null ? <Skeleton h={400} /> : (
          <TimeSeries series={series} height={400} focus="B" yFormat={M.axis} vFormat={M.fmt} xFormat={monthTick} tooltipTitle={(x) => month(x)}
            zero={M.zero} yTitle={M.title} label={`${M.label} per month for each approach`} />
        )}
      </Section>

      <Forest met={met} sens={sens} />

      <div className={l.cols2}>
        <Section eyebrow="List size" title="Does list size matter?" deck={`${M.label}, averaged over the holdout, for each list size.`} source={["reports/tables/summary.csv"]}>
          <CategoryLines xs={idx.k_values} xTitle="List size, K" yTitle={M.title} highlight={k} highlightLabel="shown" yFormat={M.axis} decimals={measure === "mean_yield" ? undefined : pctDec}
            zero={false} label={`${M.label} by list size`} height={300}
            series={ORDER.filter((a) => chosen.includes(a)).map((a) => ({ key: a, label: SHORT[a], ...seriesStyle(a),
              values: idx.k_values.map((kk) => met.summary.find((r) => r.k === kk && r.approach === a)?.[measure] ?? null) }))} />
        </Section>
        {lam && lam.length > 0 && <LambdaDial lam={lam} locked={met.selection.lambda} k={met.main_k} />}
      </div>

      <Section eyebrow="Summary" title={`Every approach, top ${k}`} deck="Averaged over the held-out months." source={["reports/tables/summary.csv"]}>
        <SummaryTable rows={present.map((a) => sk[a])} base={sk.A} k={k} />
      </Section>
    </>
  );
}

function Forest({ met, sens }: { met: Metrics; sens: Record<string, Metrics> }) {
  const [sel, setSel] = useState<string[]>(["B − A", "B − R2"]);
  const [years, setYears] = useState(false);
  const runs: [string, Metrics][] = [["Main result", met], ...Object.entries(sens).map(([n, m]) => [sensitivityName(n), m] as [string, Metrics])];
  const available = GAPS.filter((g) => met[g.key]);
  const groups = available.filter((g) => sel.includes(g.label)).map((g) => {
    const rows: IntervalRow[] = runs.filter(([, r]) => r[g.key]).map(([run, r], i) => {
      const gp = r[g.key] as Gap;
      return { key: run, label: run, mean: gp.mean, lo: gp.ci95[0], hi: gp.ci95[1], color: i === 0 ? "var(--s-B)" : "var(--ink-3)", emphasis: i === 0 };
    });
    if (years) {
      const by = (met[g.key] as Gap).by_year ?? {};
      for (const [yr, v] of Object.entries(by)) rows.push({ key: `y${yr}`, label: `${yr} only, main run (mean)`, mean: v, lo: v, hi: v, color: "var(--ink-2)" });
    }
    return { title: g.label, rows };
  });
  return (
    <Section eyebrow="Uncertainty" title="Each gap, with its 95% interval"
      deck="A pair faces the same months, so the market's shared move cancels. A bar that clears zero is a reliable difference; one that crosses it is not."
      right={<>
        <ToggleGroup label="Gaps shown" options={available.map((g) => g.label)} value={sel} onChange={setSel} />
        <Segmented label="Detail" options={["Runs", "Runs and years"] as const} value={years ? "Runs and years" : "Runs"} onChange={(v) => setYears(v !== "Runs")} />
      </>}
      source={["reports/metrics.json", "reports/sensitivity/*/metrics.json"]}>
      <IntervalPlot groups={groups} format={(v) => pts(v, 1)} tickFormat={(v) => pts(v, 0)} axisTitle="Mean monthly gap, APY points" label="Forest plot of mean monthly gaps with 95% intervals" />
    </Section>
  );
}

function LambdaDial({ lam, locked, k }: { lam: LambdaSummaryRow[]; locked: number; k: number }) {
  const grid = useMemo(() => [...new Set(lam.map((r) => r.lambda))].sort((a, b) => a - b), [lam]);
  const [i, setI] = useState(Math.max(0, grid.indexOf(locked)));
  const at = (g: number) => lam.find((r) => r.lambda === g)!;
  const cur = at(grid[i]), base = at(locked) ?? cur;
  const delta = (d: number, good: boolean, unit: string) => (Math.abs(d) < 1e-9 ? "as locked" : <span className={good ? t.up : t.down}>{pts(d, 2)} {unit} against the locked λ</span>);
  return (
    <Section eyebrow="The yield–risk dial" title={<>What <span className="nocase">λ</span> does</>}
      deck={`B's score is predicted yield minus λ times the predicted chance of collapse. λ = ${locked} was locked on 2024; the other settings were never used to choose anything.`}
      source={["reports/tables/lambda_summary.csv"]}>
      <div className={l.row}><b>λ = {grid[i]}{grid[i] === locked ? " (locked)" : ""}</b></div>
      <Slider value={i} min={0} max={grid.length - 1} onChange={setI} label="λ, APY points per unit of collapse probability" valueText={`λ = ${grid[i]}`} />
      <Ledger cols={3}>
        <Figure size="s" label="Paid" value={apy(cur.mean_yield)} foot={delta(cur.mean_yield - base.mean_yield, cur.mean_yield >= base.mean_yield, "pts")} />
        <Figure size="s" label={`Precision@${k}`} value={pct(cur.precision_at_k, 1)} foot={delta((cur.precision_at_k - base.precision_at_k) * 100, cur.precision_at_k >= base.precision_at_k, "pp")} />
        <Figure size="s" label="Collapsed" value={pct(cur.collapse_share, 1)} foot={delta((cur.collapse_share - base.collapse_share) * 100, cur.collapse_share <= base.collapse_share, "pp")} />
      </Ledger>
      <div className={l.cols2}>
        <CategoryLines xs={grid} xTitle="λ" yTitle="Paid, %" highlight={grid[i]} yFormat={(v) => `${v.toFixed(0)}%`} decimals={(v, dec) => `${v.toFixed(dec)}%`} height={210} label="Paid by λ"
          series={[{ key: "y", label: "Paid", color: color("B"), values: grid.map((g) => at(g).mean_yield) }]} />
        <CategoryLines xs={grid} xTitle="λ" yTitle="Collapsed" highlight={grid[i]} yFormat={(v) => `${(v * 100).toFixed(0)}%`} decimals={pctDec} height={210} label="Collapse share by λ"
          series={[{ key: "c", label: "Collapsed", color: "var(--down)", values: grid.map((g) => at(g).collapse_share) }]} />
      </div>
    </Section>
  );
}

function SummaryTable({ rows, base, k }: { rows: SummaryRow[]; base?: SummaryRow; k: number }) {
  return (
    <div className={t.wrap}>
      <table className={`${t.table} ${t.sticky}`}>
        <thead><tr><th>Approach</th><th className={t.r}>Paid</th><th className={t.r}>vs A</th><th className={t.r} title="Standard deviation across months">Spread (sd)</th>
          <th className={t.r}>Precision@{k}</th><th className={t.r} title="TVL fell below half its level at t, or the pool died, within 30 days">Collapsed</th>
          <th className={t.r} title="Sensitivity: TVL below half at day 30 only">At day 30</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const dl = base && r.approach !== "A" ? r.mean_yield - base.mean_yield : null;
            return (
              <tr key={r.approach}>
                <td><ApproachKey a={r.approach} sub={BLURB[r.approach]} /></td>
                <td className={`${t.r} ${t.strong}`}>{apy(r.mean_yield)}</td>
                <td className={t.r}>{dl == null ? <span className={t.muted}>baseline</span> : <span className={dl > 0 ? t.up : dl < 0 ? t.down : ""}>{pts(dl)}</span>}</td>
                <td className={t.r}>{r.sd_yield.toFixed(1)}</td>
                <td className={t.r}>{pct(r.precision_at_k, 1)}</td>
                <td className={t.r}>{pct(r.collapse_share, 1)}</td>
                <td className={t.r}>{pct(r.collapse_share_end, 1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
