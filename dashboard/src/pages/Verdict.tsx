import { useMemo, useState } from "react";
import { useIndex, useMetrics, useMonthly, useMonths, useSelection } from "../data/hooks";
import { measureSeries, monthlyIndex, summaryAt, validationResult } from "../data/selectors";
import type { Index, Metrics, MonthInfo, Selection } from "../data/types";
import { color, NAMES, ORDER, SHORT, seriesStyle } from "../domain/approaches";
import { apy, int, month, pct, pts } from "../domain/format";
import { verdict } from "../domain/measures";
import { SlopeChart, type SlopeRow } from "../charts/SlopeChart";
import { Section } from "../ui/Section";
import { Figure, Ledger } from "../ui/Ledger";
import { Tag, ToggleGroup } from "../ui/controls";
import { EmptyState, HoldoutLocked, Skeleton } from "../ui/states";
import { ResultChart } from "../features/verdict/ResultChart";
import { ApproachTable, CiBar, CompositionTable, ExploreLink, Swap } from "../features/verdict/parts";
import v from "../features/verdict/verdict.module.css";
import l from "./layout.module.css";

export default function Verdict() {
  const idx = useIndex(), met = useMetrics(), sel = useSelection(), months = useMonths();
  if (idx === undefined || met === undefined || sel === undefined) return <div className={l.page}><Skeleton h={180} /><Skeleton h={520} /></div>;
  if (!idx) return <div className={l.page}><EmptyState title="This source has no index">Re-run <code>npm run data</code>.</EmptyState></div>;
  return met ? <Scored met={met} /> : <Sealed sel={sel} idx={idx} months={months ?? []} />;
}

/* ------------------------------------------------------------------------------------------------ scored */
function Scored({ met }: { met: Metrics }) {
  const monthly = useMonthly();
  const k = met.main_k, months = met.holdout_months;
  const sk = useMemo(() => summaryAt(met.summary, k), [met, k]);
  const index = useMemo(() => monthlyIndex(monthly ?? [], k), [monthly, k]);
  const present = ORDER.filter((a) => sk[a]);
  const [shown, setShown] = useState<string[]>(["B", "A", "R2"].filter((a) => sk[a]));
  const [at, setAt] = useState<number | null>(null);
  const g = met.gap_B_minus_A, gr = met.gap_B_minus_R2;
  const vA = verdict(g, "B", "A");
  const series = useMemo(() => measureSeries(index, months, shown, "mean_yield").map((s) => ({ ...s, ...seriesStyle(s.key), label: SHORT[s.key] })), [index, months, shown]);
  const atMonth = at != null ? months[at] : null;
  const slope: SlopeRow[] = (["A", "R2", "C", "B"] as const).filter((a) => sk[a]?.mean_headline != null).map((a) => ({
    key: a, label: SHORT[a], name: NAMES[a], ...seriesStyle(a), from: sk[a].mean_headline!, to: sk[a].mean_yield, strong: a === "A" || a === "B",
  }));
  const last = months[months.length - 1];

  return (
    <div className={l.page}>
      <header className={v.hero}>
        <h1 className={v.display} aria-label={`B paid an average APY of ${apy(sk.B?.mean_yield)}; A paid ${apy(sk.A?.mean_yield)}.`}>
          <span className={v.line}><span className={`${v.chip} ${v.chipB}`} aria-hidden>B</span>Paid {apy(sk.B?.mean_yield)}</span>
          <span className={v.line}><span className={`${v.chip} ${v.chipA}`} aria-hidden>A</span>Paid {apy(sk.A?.mean_yield)}</span>
        </h1>
        <div className={v.aside}>
          <span className={v.label}>Verdict, {months.length} held-out months, {month(months[0])} to {month(last)}</span>
          <p className={v.claim}>
            Picking {k} pools a month by predicted yield net of collapse risk (B) paid <strong>{Math.abs(g.mean).toFixed(1)} percentage points</strong> of
            APY {g.mean >= 0 ? "more" : "less"} than taking the highest advertised APYs (A), averaged over the months.
          </p>
          <p className={v.verdictLine}>
            <Tag tone={vA.tone === "up" ? "up" : vA.tone === "down" ? "down" : undefined}>{vA.title}</Tag>
            <span>{vA.text} B paid more in {g.months_won} of {g.months} months{g.wilcoxon_p != null ? ` (Wilcoxon p = ${g.wilcoxon_p.toPrecision(2)})` : ""}.</span>
          </p>
        </div>
      </header>
      <Ledger cols={3}>
        <Figure strong label="B − A, mean monthly gap" value={`${pts(g.mean, 2)} pts`} tone={g.ci95[0] > 0 ? "up" : g.ci95[1] < 0 ? "down" : ""}
          foot={`95% interval ${pts(g.ci95[0], 2)} to ${pts(g.ci95[1], 2)}`}><CiBar lo={g.ci95[0]} hi={g.ci95[1]} mean={g.mean} /></Figure>
        <Figure label="B − R2, against the strongest one-line rule" value={`${pts(gr.mean, 1)} pts`} tone={gr.ci95[0] > 0 ? "up" : gr.ci95[1] < 0 ? "down" : ""}
          foot={`95% interval ${pts(gr.ci95[0], 1)} to ${pts(gr.ci95[1], 1)}`}><CiBar lo={gr.ci95[0]} hi={gr.ci95[1]} mean={gr.mean} /></Figure>
        <Figure label="Picks that collapsed within 30 days" value={<>{pct(sk.B?.collapse_share, 1)} <small className={v.unit}>B</small> {pct(sk.A?.collapse_share, 1)} <small className={v.unit}>A</small></>}
          foot={(sk.B?.collapse_share ?? 0) < (sk.A?.collapse_share ?? 0) ? "B's picks collapsed less often than A's." : "B is not safer than A: its gain is in yield, not in risk."} />
      </Ledger>

      <Section eyebrow="Month by month" title="What each list paid, and the gap between B and A"
        deck={`Each month, every approach picked its top ${k} using only what was known before the 1st, then earned whatever those pools paid over the next 30 days.`}
        source={["reports/metrics.json", "reports/tables/monthly.csv"]}>
        <div className={v.chartControls}>
          <ToggleGroup label="Lists shown" options={present} value={shown} onChange={setShown} color={color} dash={(a) => seriesStyle(a).dash} format={(a) => SHORT[a]} />
          <span className={v.hint}>Hover, tap or use ← → to read a month</span>
        </div>
        <Readout at={atMonth} rows={series.map((s) => ({ key: s.key, label: s.label, v: atMonth ? index.get(atMonth)?.[s.key]?.mean_yield : sk[s.key]?.mean_yield }))}
          gap={atMonth ? g.per_month[atMonth] : g.mean} months={months.length} />
        {monthly === undefined ? <Skeleton h={560} /> : (
          <ResultChart months={months} series={series} gap={g.per_month} gapMean={g.mean} ci={g.ci95} onScrub={setAt}
            label="Realised APY per month for each list, with the monthly gap between B and A beneath" />
        )}
      </Section>

      <div className={l.cols2}>
        {slope.length > 0 && (
          <Section eyebrow="Promised against paid" title={(sk.A?.mean_headline ?? 0) > (sk.A?.mean_yield ?? 0) ? "Headline rates overstate what pools pay" : "What the lists promised, and what they paid"}
            deck={`The top ${k} by headline APY advertised ${apy(sk.A?.mean_headline, 0)} on average and paid ${apy(sk.A?.mean_yield, 0)}. Part of a high headline is token rewards that shrink as money arrives; part is payment for risk.`}
            source={["reports/metrics.json"]}>
            <SlopeChart rows={slope} fromTitle="Advertised on the day" toTitle="Paid over the next 30 days" format={(x) => apy(x, 0)} height={400}
              label="Advertised headline APY against realised APY for each list" />
          </Section>
        )}
        {met.added_by_B && (
          <Section eyebrow="The swap" title="What B changed in A's list" source={["reports/metrics.json"]}>
            <Swap met={met} />
          </Section>
        )}
      </div>

      <Section eyebrow="Composition" title="What the lists held" deck="Medians over the holdout's decision dates: how much each list leaned on headline rates, size, token rewards and stablecoins."
        source={["reports/metrics.json"]}>
        <CompositionTable rows={met.composition} />
      </Section>

      <Section eyebrow="All approaches" title={`Six ways to pick ${k} pools`} deck={`Averaged over the ${months.length} held-out months. A shared month cancels the market's common move, so the gaps are paired.`}
        source={["reports/metrics.json", "reports/tables/monthly.csv"]}>
        <ApproachTable sk={sk} k={k} monthly={index} months={months} />
      </Section>

      <ExploreLink date={last} text={`Every eligible pool of a month in 3D, who picked it, what it paid next, and the full lists. Jaccard overlap of A's and B's lists averaged ${met.jaccard_A_B_mean.toFixed(2)}.`} />
    </div>
  );
}

function Readout({ at, rows, gap, months }: { at: string | null; rows: { key: string; label: string; v: number | null | undefined }[]; gap: number | undefined; months: number }) {
  return (
    <div className={v.readout} aria-live="polite">
      <span className={v.readoutWhen}>{at ? month(at) : `Average of ${months} months`}</span>
      {rows.map((r) => <span key={r.key} className={v.readoutItem}>{r.label} <b>{apy(r.v)}</b></span>)}
      <span className={v.readoutItem}>B − A <b>{pts(gap, 2)}</b></span>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------ sealed */
function Sealed({ sel, idx, months }: { sel: Selection | null; idx: Index; months: MonthInfo[] }) {
  const res = sel ? validationResult(sel) : null;
  const B = res?.B, A = res?.rules.A;
  const slope: SlopeRow[] = [];
  for (const a of ["A", "R2"] as const) { const r = res?.rules[a]; if (r?.mean_headline != null) slope.push({ key: a, label: SHORT[a], name: NAMES[a], ...seriesStyle(a), from: r.mean_headline, to: r.mean_yield, strong: a === "A" }); }
  if (B?.mean_headline != null) slope.push({ key: "B", label: "B", name: NAMES.B, ...seriesStyle("B"), from: B.mean_headline, to: B.mean_yield, strong: true });
  const last = months[months.length - 1]?.date;
  return (
    <div className={l.page}>
      <header className={v.hero}>
        <h1 className={v.display} aria-label={`On the 2024 validation months B paid ${apy(B?.mean_yield)}; A paid ${apy(A?.mean_yield)}.`}>
          <span className={v.line}><span className={`${v.chip} ${v.chipB}`} aria-hidden>B</span>Paid {apy(B?.mean_yield)}</span>
          <span className={v.line}><span className={`${v.chip} ${v.chipA}`} aria-hidden>A</span>Paid {apy(A?.mean_yield)}</span>
        </h1>
        <div className={v.aside}>
          <span className={v.label}>Verdict, validation year only</span>
          <p className={v.claim}>On the 12 validation months of 2024 the model's {idx.main_k} picks (B) paid {apy(B?.mean_yield)}, against {apy(A?.mean_yield)} for the top headline APY (A).</p>
        </div>
      </header>
      <Ledger cols={2}>
        <Figure strong label="Pools with history" value={int(idx.manifest.pools_with_history)} foot="Choices were made on the 12 months of 2024 only." />
        {B && <Figure label={`B's good picks, Precision@${idx.main_k}`} value={pct(B.precision_at_k, 1)} />}
      </Ledger>
      <HoldoutLocked />
      {slope.length > 0 && (
        <Section eyebrow="Promised against paid, 2024" title={(A?.mean_headline ?? 0) > (A?.mean_yield ?? 0) ? "Headline rates overstate what pools pay" : "What the lists promised, and what they paid"} source={["reports/selection.json"]}>
          <SlopeChart rows={slope} fromTitle="Advertised on the day" toTitle="Paid over the next 30 days" format={(x) => apy(x, 0)} label="Advertised against paid, validation year" />
        </Section>
      )}
      {last && <ExploreLink date={last} text="Every eligible pool of a month in 3D, placed by what was known before the decision date." />}
    </div>
  );
}

