import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { rows, useData, usePools, type Columnar, type ListRow, type Metrics, type MonthInfo, type MonthlyRow } from "../data";
import { Avatar, Card, Chips, Loading, Segmented, Stat, SyntheticBanner } from "../components/ui";
import { CloudCard } from "../components/CloudCard";
import { apy, month, monthShort, pct, pts, tone, usd, year } from "../format";
import { color, NAMES, ORDER, SHORT } from "../theme";

export default function Months() {
  const { date } = useParams();
  const nav = useNavigate();
  const info = useData<MonthInfo[]>("months.json");
  const met = useData<Metrics>("metrics.json");
  if (info === undefined || met === undefined) return <Loading h={420} />;
  const list = met ? info!.filter((m) => m.period === "holdout") : info!;
  if (!list.length) return <Card><div className="empty">No months exported.</div></Card>;
  const sel = date && list.some((m) => m.date === date) ? date : list[list.length - 1].date;
  const gap = met?.gap_B_minus_A.per_month ?? {};
  const maxGap = Math.max(1e-9, ...Object.values(gap).map(Math.abs));
  return (
    <>
      <SyntheticBanner />
      <Card title={met ? "Holdout months" : "Months (training and validation only; the holdout is sealed)"}
        sub={met ? "Bar under each month: B − A that month (blue: B ahead)" : "Eligible pools at each decision date"}>
        <div className="months">
          {list.map((m) => {
            const g = gap[m.date];
            return (
              <button key={m.date} className={`month-btn ${m.date === sel ? "on" : ""}`} onClick={() => nav(`/months/${m.date}`)}>
                <div className="m">{monthShort(m.date)}</div><div className="y">{year(m.date)}</div>
                <div className="bar" style={{ background: g == null ? "var(--wash)" : g >= 0 ? "var(--s-B)" : "var(--slate)",
                  width: g == null ? "100%" : `${Math.max(12, (Math.abs(g) / maxGap) * 100)}%`, margin: "5px auto 0" }} />
              </button>
            );
          })}
        </div>
      </Card>
      {met && <MonthStats date={sel} met={met} />}
      <CloudCard date={sel} title={`The opportunity set on ${month(sel)}`} />
      {met && <Lists date={sel} k0={met.main_k} />}
    </>
  );
}

function MonthStats({ date, met }: { date: string; met: Metrics }) {
  const monthlyC = useData<Columnar>("monthly.json");
  const mrows = useMemo(() => rows<MonthlyRow>(monthlyC).filter((r) => r.decision_date === date && r.k === met.main_k), [monthlyC, date, met.main_k]);
  const jac = useData<Columnar>("jaccard.json");
  const j = rows<{ decision_date: string; jaccard_A_B: number }>(jac).find((r) => r.decision_date === date);
  const by = Object.fromEntries(mrows.map((r) => [r.approach, r]));
  const g = met.gap_B_minus_A.per_month[date];
  return (
    <div className="grid g4">
      {(["A", "B", "R2"] as const).map((a) => by[a] && (
        <Card key={a}><Stat label={<><span className="dot" style={{ background: color(a) }} />{SHORT[a]} paid</>} value={apy(by[a].mean_yield)}
          foot={`${pct(by[a].collapse_share)} collapsed, precision@${met.main_k} ${pct(by[a].precision_at_k)}`} /></Card>
      ))}
      <Card><Stat label="B − A this month" value={<span style={{ color: (g ?? 0) >= 0 ? "var(--up)" : "var(--down)" }}>{pts(g, 2)} pts</span>}
        foot={j ? `lists overlap: Jaccard ${j.jaccard_A_B.toFixed(2)}` : undefined} /></Card>
    </div>
  );
}

function Lists({ date, k0 }: { date: string; k0: number }) {
  const nav = useNavigate();
  const pools = usePools();
  const slC = useData<Columnar>("shortlists.json");
  const all = useMemo(() => rows<ListRow>(slC), [slC]);
  const [k, setK] = useState(k0);
  const [shown, setShown] = useState<string[]>(["A", "B", "C"]);
  if (slC === undefined || !pools) return <Loading h={300} />;
  const here = all.filter((r) => r.decision_date === date && r.k === k);
  const inA = new Set(here.filter((r) => r.approach === "A").map((r) => r.p));
  const inB = new Set(here.filter((r) => r.approach === "B").map((r) => r.p));
  const present = ORDER.filter((a) => here.some((r) => r.approach === a));
  const ks = [...new Set(all.map((r) => r.k))].sort((a, b) => a - b);
  return (
    <>
      <div className="card fade-in" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", padding: "14px 18px" }}>
        <span className="stat-label">The lists for {month(date)}</span>
        <Segmented options={ks} value={k} onChange={setK} format={(v) => `K = ${v}`} />
        <div style={{ marginLeft: "auto" }}><Chips options={present} value={shown} onChange={setShown} color={color} format={(a) => SHORT[a]} /></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.min(3, shown.length)}, minmax(0, 1fr))` }}>
        {ORDER.filter((a) => shown.includes(a)).map((a) => {
          const lst = here.filter((r) => r.approach === a).sort((x, y) => x.rank - y.rank);
          const model = a === "B" || a === "C" || a === "B_lin";
          return (
            <Card key={a} flush title={<><span className="dot" style={{ background: color(a), marginRight: 8 }} />{SHORT[a]}, {NAMES[a]}</>}
              sub={`${lst.filter((r) => r.y_collapse).length} of ${lst.length} collapsed`} source={["reports/tables/shortlists.parquet"]}>
              <div className="scroll" style={{ maxHeight: 640 }}>
                <table className="table fixed">
                  <colgroup><col style={{ width: 40 }} /><col /><col style={{ width: 80 }} /><col style={{ width: 92 }} /></colgroup>
                  <thead><tr><th style={{ paddingLeft: 16 }}>#</th><th>Pool</th><th className="r" title={model ? "The model's predicted realised APY" : "Advertised APY on the day before t"}>{model ? "Predicted" : "Advertised"}</th><th className="r" style={{ paddingRight: 16 }}>Paid</th></tr></thead>
                  <tbody>
                    {lst.map((r) => {
                      const p = pools[r.p];
                      const also = [a !== "A" && inA.has(r.p) && "A", a !== "B" && inB.has(r.p) && "B"].filter(Boolean).join(" ");
                      return (
                        <tr key={r.p} className="click" onClick={() => p && nav(`/pool/${p.pool_id}`)}>
                          <td style={{ paddingLeft: 16, color: "var(--slate)" }}>{r.rank}</td>
                          <td><div className="pool-cell">
                            <Avatar text={p?.symbol ?? "?"} seed={p?.project ?? ""} size={28} />
                            <div style={{ minWidth: 0 }}><div className="t">{p?.symbol ?? "?"} {also && <span className="pill" style={{ fontSize: 10, padding: "0 6px" }} title={`Also picked by ${also}`}>+{also}</span>}</div>
                              <div className="s">{p?.project}, {p?.chain}, {usd(r.tvl_now)}</div></div>
                          </div></td>
                          <td className="r">{model ? apy(r.yhat) : apy(r.apy_now)}{model && <div style={{ color: "var(--slate)", fontSize: 11 }} title="Advertised APY at t">adv. {apy(r.apy_now)}</div>}</td>
                          <td className="r" style={{ paddingRight: 16 }}>
                            <b style={{ color: r.y_collapse ? "var(--down)" : undefined }}>{apy(r.y_yield)}</b>
                            {r.y_collapse && <div><span className="pill down" style={{ fontSize: 10.5, padding: "1px 6px" }}>collapsed</span></div>}
                            {!r.y_collapse && r.y_yield != null && <div title="Paid minus advertised at t">
                              <span className={`pill ${tone(r.y_yield - r.apy_now)}`} style={{ fontSize: 10.5, padding: "0 6px" }}>{pts(r.y_yield - r.apy_now)}</span></div>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
