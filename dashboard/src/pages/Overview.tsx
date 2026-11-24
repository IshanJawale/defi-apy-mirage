import { useMemo, useState } from "react";
import { rows, useData, type Columnar, type Index, type Metrics, type MonthInfo, type MonthlyRow, type Selection } from "../data";
import { Card, Chips, HoldoutLocked, Loading, SyntheticBanner } from "../components/ui";
import { CloudCard } from "../components/CloudCard";
import { Scrub } from "../charts/Scrub";
import { Sparkline } from "../charts/Small";
import { Drop, type DropRow } from "../charts/Drop";
import { apy, d, month, monthShort, pct, pts, year } from "../format";
import { color, NAMES, ORDER, SHORT } from "../theme";
import { verdict } from "../lib";

type WithHeadline = Metrics["summary"][number] & { mean_headline?: number };
const WIDTH: Record<string, number> = { B: 2.8, A: 1.8, R2: 1.5 };

export default function Overview() {
  const idx = useData<Index>("index.json");
  const met = useData<Metrics>("metrics.json");
  const sel = useData<Selection>("selection.json");
  const monthsInfo = useData<MonthInfo[]>("months.json");
  if (idx === undefined || met === undefined || sel === undefined) return <div className="page"><Loading h={480} /></div>;
  return met ? <Scored met={met} /> : <Sealed sel={sel} idx={idx!} last={monthsInfo?.[monthsInfo.length - 1]?.date} />;
}

function Scored({ met }: { met: Metrics }) {
  const monthlyC = useData<Columnar>("monthly.json");
  const monthly = useMemo(() => rows<MonthlyRow>(monthlyC), [monthlyC]);
  const k = met.main_k;
  const sk = Object.fromEntries((met.summary as WithHeadline[]).filter((r) => r.k === k).map((r) => [r.approach, r]));
  const g = met.gap_B_minus_A, gr = met.gap_B_minus_R2;
  const months = met.holdout_months;
  const [shown, setShown] = useState<string[]>(["B", "A", "R2"]);
  const [at, setAt] = useState<number | null>(null);

  const byMonth = useMemo(() => {
    const m = new Map<string, Record<string, number>>();
    for (const r of monthly.filter((r) => r.k === k)) {
      const key = String(r.decision_date).slice(0, 10);
      m.set(key, { ...(m.get(key) ?? {}), [r.approach]: r.mean_yield });
    }
    return m;
  }, [monthly, k]);
  const series = ORDER.filter((a) => shown.includes(a) && sk[a]).map((a) => ({
    key: a, label: SHORT[a], color: color(a), width: WIDTH[a] ?? 1.3,
    points: months.map((t) => ({ x: d(t), y: byMonth.get(t)?.[a] ?? null })),
  }));
  const atMonth = at != null ? months[at] : null;
  const B = atMonth ? byMonth.get(atMonth)?.B : sk.B?.mean_yield;
  const A = atMonth ? byMonth.get(atMonth)?.A : sk.A?.mean_yield;
  const gap = atMonth ? g.per_month[atMonth] : g.mean;
  const vA = verdict(g, "B", "A"), vR = verdict(gr, "B", "R2");
  const drop: DropRow[] = (["A", "R2", "B"] as const).filter((a) => sk[a]?.mean_headline != null).map((a) => ({
    key: a, label: SHORT[a], name: NAMES[a], color: color(a), adv: sk[a].mean_headline!, paid: sk[a].mean_yield, strong: a !== "R2",
  }));
  const safer = (sk.B?.collapse_share ?? 0) < (sk.A?.collapse_share ?? 0);

  return (
    <>
      <div className="wrap hero">
        <SyntheticBanner />
        <div className="who"><b>The model (B)</b> picking {k} DeFi pools a month, judged by what they actually paid</div>
        <div className="fig xxl" aria-live="polite">{apy(B)}</div>
        <div className="when">
          {atMonth ? `realised APY of B's ${k} picks for ${month(atMonth)}` : `average realised APY over ${months.length} held-out months, ${month(months[0])} to ${month(months[months.length - 1])}`}
        </div>
        <div className="vs">
          <span><span className={`delta ${gap >= 0 ? "up" : "down"}`}>{pts(gap, 2)} points</span> {atMonth ? "against" : "a month against"} A, the top headline APY</span>
          <span className="small">A paid <b style={{ color: "var(--ink)" }}>{apy(A)}</b></span>
          {!atMonth && <span className="small">B paid more in {g.months_won} of {g.months} months</span>}
        </div>
        <div className="controls">
          <Chips options={ORDER.filter((a) => sk[a])} value={shown} onChange={setShown} color={color} format={(a) => SHORT[a]} />
          <span className="small">Move across the chart to read any month</span>
        </div>
        {monthlyC === undefined ? <Loading h={400} /> : (
          <Scrub series={series} height={400} focus="B" yFormat={(v) => `${v.toFixed(0)}%`} vFormat={(v) => apy(v)} xFormat={(x) => `${monthShort(x)} ${year(x).slice(2)}`}
            onScrub={(i) => setAt(i)} />
        )}
        <div className="source">From reports/metrics.json and reports/tables/monthly.csv</div>
      </div>

      <div className="page">
        <div className="trio">
          <div>
            <div className="label">{vA.title.replace(/\.$/, "")}, per month</div>
            <div className={`fig l ${g.mean >= 0 ? "up" : "down"}`} style={{ marginTop: 10 }}>{pts(g.mean, 2)}</div>
            <p>95% interval {pts(g.ci95[0], 2)} to {pts(g.ci95[1], 2)} APY points. B paid more in {g.months_won} of {g.months} months{g.wilcoxon_p != null ? ` (Wilcoxon p = ${g.wilcoxon_p.toPrecision(2)})` : ""}.</p>
          </div>
          <div>
            <div className="label">{vR.title.replace(/\.$/, "")}, per month</div>
            <div className={`fig l ${gr.mean >= 0 ? "up" : "down"}`} style={{ marginTop: 10 }}>{pts(gr.mean, 1)}</div>
            <p>R2 picks large pools by base APY. It paid far less, and its picks collapsed {pct(sk.R2?.collapse_share, 1)} of the time against B's {pct(sk.B?.collapse_share, 1)}.</p>
          </div>
          <div>
            <div className="label">B's picks that collapsed within 30 days</div>
            <div className="fig l" style={{ marginTop: 10 }}>{pct(sk.B?.collapse_share, 1)}</div>
            <p>A's: {pct(sk.A?.collapse_share, 1)}. {safer ? "B's picks collapsed less often than A's." : "B is not safer than A: its gain is in yield, not in risk."}</p>
          </div>
        </div>

        {drop.length > 0 && sk.A?.mean_headline != null && (
          <div className="split">
            <div className="lede">
              <h2>Promised against paid</h2>
              <p>On each decision date the top {k} by headline APY advertised {apy(sk.A.mean_headline, 0)} on average. Over the next 30 days they paid {apy(sk.A.mean_yield, 0)}.</p>
              <p>A high headline rate is partly token rewards that shrink as money arrives, and partly payment for risk. B ranks by what a pool is expected to pay, minus a charge for the chance it collapses: its picks advertised {apy(sk.B.mean_headline!, 0)} and paid {apy(sk.B.mean_yield, 0)}.</p>
              <div className="source">From reports/metrics.json</div>
            </div>
            <Drop rows={drop} height={420} />
          </div>
        )}

        <Card level={2} title="Every approach" sub={`The top ${k} each month, averaged over the holdout`} source={["reports/metrics.json", "reports/tables/monthly.csv"]}>
          <table className="table fixed">
            <colgroup><col /><col style={{ width: 150 }} /><col style={{ width: 110 }} /><col style={{ width: 110 }} /><col style={{ width: 110 }} /><col style={{ width: 110 }} /></colgroup>
            <thead><tr><th>Approach</th><th>Month by month</th><th className="r">Paid</th><th className="r">Against A</th><th className="r">Collapsed</th><th className="r">Precision@{k}</th></tr></thead>
            <tbody>
              {ORDER.filter((a) => sk[a]).map((a) => {
                const vals = months.map((t) => byMonth.get(t)?.[a]).filter((v): v is number => v != null);
                const dl = a === "A" ? null : sk[a].mean_yield - sk.A.mean_yield;
                return (
                  <tr key={a}>
                    <td><div className="pool-cell"><span className="swatch" style={{ background: color(a), width: 16, height: 3 }} />
                      <div><div className="t">{NAMES[a]}</div><div className="s">{SHORT[a]}</div></div></div></td>
                    <td><Sparkline values={vals} color={color(a)} width={130} height={30} /></td>
                    <td className="r" style={{ fontWeight: 600 }}>{apy(sk[a].mean_yield)}</td>
                    <td className="r">{dl == null ? <span className="small">baseline</span> : <span className={`delta ${dl > 0 ? "up" : dl < 0 ? "down" : ""}`}>{pts(dl)}</span>}</td>
                    <td className="r">{pct(sk[a].collapse_share, 1)}</td>
                    <td className="r">{pct(sk[a].precision_at_k, 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        <CloudCard date={months[months.length - 1]} />
      </div>
    </>
  );
}

function Sealed({ sel, idx, last }: { sel: Selection | null; idx: Index; last?: string }) {
  const ch = sel?.feature_sets[sel.chosen_feature_set];
  const b = ch ? (Object.entries(ch.lambda_table).find(([l]) => +l === ch.lambda)?.[1] as { mean_yield: number; mean_headline?: number; precision_at_k: number } | undefined) : undefined;
  const val = sel ? Object.fromEntries((sel.rules_on_validation as WithHeadline[]).map((r) => [r.approach, r])) : {};
  const drop: DropRow[] = [];
  for (const a of ["A", "R2"] as const) if (val[a]?.mean_headline != null) drop.push({ key: a, label: SHORT[a], name: NAMES[a], color: color(a), adv: val[a].mean_headline!, paid: val[a].mean_yield, strong: a === "A" });
  if (b?.mean_headline != null) drop.push({ key: "B", label: "B", name: NAMES.B, color: color("B"), adv: b.mean_headline, paid: b.mean_yield, strong: true });
  return (
    <>
      <div className="wrap hero">
        <SyntheticBanner />
        <div className="who"><b>The model (B)</b> on the 2024 validation months</div>
        <div className="fig xxl">{apy(b?.mean_yield)}</div>
        <div className="when">average realised APY of B's 30 picks, against {apy(val.A?.mean_yield)} for the top headline APY</div>
      </div>
      <div className="page">
        <HoldoutLocked />
        {drop.length > 0 && <div className="split"><div className="lede"><h2>Promised against paid, 2024</h2>
          <p>{idx.manifest.pools_with_history.toLocaleString()} pools. Choices were made on these 12 months only.</p></div><Drop rows={drop} height={400} /></div>}
        {last && <CloudCard date={last} />}
      </div>
    </>
  );
}
