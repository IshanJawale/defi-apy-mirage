import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { rows, useData, type Columnar, type Index, type Metrics, type MonthInfo, type MonthlyRow, type Selection } from "../data";
import { Banner, Card, Chips, HoldoutLocked, Loading, SyntheticBanner } from "../components/ui";
import { CloudCard } from "../components/CloudCard";
import { LineChart } from "../charts/LineChart";
import { GapBars, HBars, Sparkline } from "../charts/Small";
import { Drop, type DropRow } from "../charts/Drop";
import { apy, month, monthShort, pct, pts, year } from "../format";
import { color, NAMES, ORDER, SHORT } from "../theme";
import { seriesFor, verdict } from "../lib";

type Pair = { adv: number; paid: number };
type WithHeadline = Metrics["summary"][number] & { mean_headline?: number };
const deep = (a: string) => `var(--d-${a})`;

export default function Overview() {
  const idx = useData<Index>("index.json");
  const met = useData<Metrics>("metrics.json");
  const sel = useData<Selection>("selection.json");
  const monthsInfo = useData<MonthInfo[]>("months.json");
  if (idx === undefined || met === undefined || sel === undefined) return <div className="page"><Loading h={420} /></div>;

  // the hero's numbers: the holdout if it has been scored, otherwise the 2024 validation months
  const pairs: Record<string, Pair> = {};
  if (met) {
    for (const r of met.summary.filter((s) => s.k === met.main_k) as WithHeadline[])
      if (r.mean_headline != null) pairs[r.approach] = { adv: r.mean_headline, paid: r.mean_yield };
  } else if (sel) {
    for (const r of sel.rules_on_validation as WithHeadline[])
      if (r.mean_headline != null) pairs[r.approach] = { adv: r.mean_headline, paid: r.mean_yield };
    const ch = sel.feature_sets[sel.chosen_feature_set];
    const b = Object.entries(ch.lambda_table).find(([l]) => +l === ch.lambda)?.[1] as { mean_headline?: number; mean_yield: number } | undefined;
    if (b?.mean_headline != null) pairs.B = { adv: b.mean_headline, paid: b.mean_yield };
  }
  const k = met?.main_k ?? idx!.main_k;
  const drop: DropRow[] = (["A", "R2", "B"] as const).filter((a) => pairs[a]).map((a) => ({
    key: a, label: SHORT[a], name: NAMES[a], color: deep(a), adv: pairs[a].adv, paid: pairs[a].paid, strong: a === "B" || a === "A",
  }));
  const A = pairs.A;
  const lastMonth = met ? met.holdout_months[met.holdout_months.length - 1] : monthsInfo?.[monthsInfo.length - 1]?.date;

  return (
    <>
      <section className="hero">
        <div className="hero-in">
          <div className="glass">
            <h1>{A ? <><span>The top {k}</span><span>advertised {A.adv.toFixed(0)}%.</span><span>They paid {A.paid.toFixed(0)}%.</span></> : <>Picking where to deposit</>}</h1>
            <p>
              Sorting about 15,000 DeFi pools by headline APY keeps catching rates at their peak, and the pools most likely to
              collapse. Two alternatives take the same test: a model of what each pool will actually pay (B), and a one-line
              rule, top base APY among pools over $10M (R2). Thirty pools a month, judged only by what they paid.
            </p>
            <div className="note">
              {met
                ? <>Averages over the {met.holdout_months.length} held-out months, {month(met.holdout_months[0])} to {month(lastMonth!)}, equal weights.</>
                : <>Averages over the 12 validation months of 2024, the only months the choices were made on.</>}
            </div>
            {lastMonth && <Link className="btn-primary" to={`/months/${lastMonth}`}>Open the latest month</Link>}
          </div>
          {drop.length > 0 && <div className="opaque"><Drop rows={drop} height={420} /></div>}
        </div>
      </section>

      <div className="page">
        <SyntheticBanner />
        {met ? <Scored met={met} /> : <Sealed sel={sel} idx={idx!} />}
        {lastMonth && <CloudCard date={lastMonth} />}
      </div>
    </>
  );
}

function Scored({ met }: { met: Metrics }) {
  const monthlyC = useData<Columnar>("monthly.json");
  const monthly = useMemo(() => rows<MonthlyRow>(monthlyC), [monthlyC]);
  const k = met.main_k;
  const [chosen, setChosen] = useState<string[]>(["A", "R2", "B"]);
  const g = met.gap_B_minus_A, gr = met.gap_B_minus_R2;
  const sk = Object.fromEntries(met.summary.filter((r) => r.k === k).map((r) => [r.approach, r]));
  const vA = verdict(g, "B", "A"), vR = verdict(gr, "B", "R2");
  const iv = (x: [number, number]) => `95% interval ${pts(x[0], 2)} to ${pts(x[1], 2)}`;
  return (
    <>
      <div className="bento" role="group" aria-label="Headline results">
        <div className="cell s2 r2">
          <h4>B against A, each month</h4>
          <div className="support">Bars are the monthly gaps; the line and band are the mean and its 95% bootstrap interval.</div>
          <div className={`figure xl ${g.mean >= 0 ? "up" : "down"}`}>{pts(g.mean, 2)} <span className="small" style={{ fontSize: 15 }}>APY points</span></div>
          <div className="small">{iv(g.ci95)}</div>
          <div className="push">
            <GapBars height={170} data={Object.entries(g.per_month).map(([x, v]) => ({ x, v }))} mean={g.mean} ci={g.ci95}
              posColor="var(--s-B)" negColor="var(--dim)" xFormat={(s2) => `${monthShort(s2)} ${year(s2).slice(2)}`} yFormat={(v) => pts(v, 0)} />
          </div>
        </div>
        <div className="cell">
          <h4>Months B paid more</h4>
          <div className="figure">{g.months_won} of {g.months}</div>
          <div className="support push">{g.wilcoxon_p != null ? `Wilcoxon p = ${g.wilcoxon_p.toPrecision(2)}` : "\u00a0"}</div>
        </div>
        <div className="cell">
          <h4>B against R2</h4>
          <div className={`figure ${gr.mean >= 0 ? "up" : "down"}`}>{pts(gr.mean, 1)} pts</div>
          <div className="support push">{iv(gr.ci95)}</div>
        </div>
        <div className="cell">
          <h4>Collapsed within 30 days</h4>
          <div className="figure">{pct(sk.B?.collapse_share, 1)}</div>
          <div className="support push">of B's picks; A's was {pct(sk.A?.collapse_share, 1)}</div>
        </div>
        <div className="cell">
          <h4>How alike are A and B?</h4>
          <div className="figure">{met.jaccard_A_B_mean.toFixed(2)}</div>
          <div className="support push">mean Jaccard overlap{met.added_by_B ? `; B swapped in ${met.added_by_B.pools} pool-months` : ""}</div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <Banner tone={vA.tone} title={vA.title}>{vA.text}</Banner>
        <Banner tone={vR.tone} title={vR.title}>{vR.text} R2 is the rule the model really has to beat: if B cannot clear it, the base/reward split carries most of the signal.</Banner>
      </div>

      <Card plain title={`What each top-${k} list paid, month by month`} sub="Mean APY over the 30 days after each decision, equal weights"
        right={<Chips options={ORDER.filter((a) => sk[a])} value={chosen} onChange={setChosen} color={color} format={(a) => SHORT[a]} />}
        source={["reports/tables/monthly.csv"]}>
        {monthlyC === undefined ? <Loading h={340} /> : (
          <LineChart series={seriesFor(monthly, k, "mean_yield", chosen)} height={340} area="B" xFormat={(x) => `${monthShort(x)} ${year(x).slice(2)}`}
            yFormat={(v) => `${v.toFixed(0)}%`} tooltipTitle={(x) => month(x)} />
        )}
      </Card>

      <div className="bento free">
        <div className="cell s2 flush">
        <Card flush className="bare" title="Every approach" sub={`Top ${k}, averaged over the holdout`} source={["reports/metrics.json", "reports/tables/monthly.csv"]}>
          <table className="table fixed">
            <colgroup><col /><col style={{ width: 88 }} /><col style={{ width: 120 }} /></colgroup>
            <tbody>
              {ORDER.filter((a) => sk[a]).map((a) => {
                const vals = monthly.filter((r) => r.k === k && r.approach === a).sort((x, y) => x.decision_date.localeCompare(y.decision_date)).map((r) => r.mean_yield);
                const dl = a === "A" ? null : sk[a].mean_yield - sk.A.mean_yield;
                return (
                  <tr key={a}>
                    <td style={{ paddingLeft: 22 }}>
                      <div className="pool-cell">
                        <span className="swatch" style={{ background: color(a), width: 12, height: 12 }} />
                        <div><div className="t">{SHORT[a]}, {NAMES[a]}</div><div className="s">collapsed {pct(sk[a].collapse_share, 1)}</div></div>
                      </div>
                    </td>
                    <td><Sparkline values={vals} color={color(a)} width={80} height={28} /></td>
                    <td className="r" style={{ paddingRight: 22 }}>
                      <div style={{ fontWeight: 600 }}>{apy(sk[a].mean_yield)}</div>
                      {dl != null && <div className={`delta ${dl > 0 ? "up" : dl < 0 ? "down" : ""}`}>{pts(dl)} vs A</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        </div>
        <div className="cell-stack s2">
        <Link className="cell" to="/strategies">
          <h4>Strategies</h4>
          <div className="support">Every list size, the sensitivity runs without the APY cap and with only large pools, and the yield–risk dial.</div>
          <div className="push small">Open strategies</div>
        </Link>
        <Link className="cell" to="/method">
          <h4>Method</h4>
          <div className="support">How a pool's last 30 days become a motif with e-means, and how the lock keeps the holdout honest.</div>
          <div className="push small">Open the method</div>
        </Link>
        <Link className="cell" to="/months">
          <h4>Months</h4>
          <div className="support">Any held-out month in 3D: where A's and B's picks sat, then what each pool went on to pay.</div>
          <div className="push small">Open the months</div>
        </Link>
        </div>
      </div>
    </>
  );
}

function Sealed({ sel, idx }: { sel: Selection | null; idx: Index }) {
  const ch = sel?.feature_sets[sel.chosen_feature_set];
  const val = sel ? Object.fromEntries(sel.rules_on_validation.map((r) => [r.approach, r])) : {};
  const b = ch ? Object.entries(ch.lambda_table).find(([l]) => +l === ch.lambda)?.[1] : undefined;
  return (
    <>
      <HoldoutLocked />
      {sel && ch && b && (
        <>
          <div className="strip">
            <div><div className="label">Chosen on 2024 validation</div><div className="figure sm">B, {sel.chosen_feature_set.replace("_", " ")}</div>
              <div className="small">λ = {ch.lambda}</div></div>
            <div><div className="label">B against A, validation yield</div>
              <div className={`figure ${b.mean_yield >= val.A.mean_yield ? "up" : "down"}`}>{pts(b.mean_yield - val.A.mean_yield, 1)} pts</div>
              <div className="small">B {apy(b.mean_yield)}, A {apy(val.A.mean_yield)}</div></div>
            <div><div className="label">Precision@30, validation</div><div className="figure">{pct(b.precision_at_k, 1)}</div>
              <div className="small">A {pct(val.A.precision_at_k, 1)}, R2 {pct(val.R2?.precision_at_k, 1)}</div></div>
            <div><div className="label">Pools with history</div><div className="figure">{idx.manifest.pools_with_history.toLocaleString()}</div>
              <div className="small">{idx.manifest.daily_rows.toLocaleString()} daily rows</div></div>
          </div>
          <Card plain title="The chosen model against the simple rules, 2024 validation" sub="Top 30 over the 12 validation months. The holdout will test whether this holds on months nobody has looked at."
            source={["reports/selection.json"]}>
            <div className="grid g3">
              {(["mean_yield", "collapse_share", "precision_at_k"] as const).map((f) => (
                <div key={f}>
                  <div className="label" style={{ marginBottom: 12 }}>{{ mean_yield: "Paid (realised APY)", collapse_share: "Share that collapsed", precision_at_k: "Precision@30" }[f]}</div>
                  <HBars max={f === "precision_at_k" ? 1 : undefined} format={(v) => (f === "mean_yield" ? apy(v) : pct(v, 1))}
                    rows={[...sel.rules_on_validation.map((r) => ({ key: r.approach, label: SHORT[r.approach], value: r[f], color: color(r.approach) })),
                      { key: "B", label: "B", value: b[f], color: color("B") }]} />
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </>
  );
}
