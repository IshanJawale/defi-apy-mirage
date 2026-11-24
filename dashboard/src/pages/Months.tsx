import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { rows, useData, usePools, type Columnar, type ListRow, type Metrics, type MonthInfo, type MonthlyRow } from "../data";
import { Avatar, Card, Chips, Loading, Segmented, SyntheticBanner } from "../components/ui";
import { CloudCard } from "../components/CloudCard";
import { apy, month, monthLong, monthShort, pct, pts, tone, year } from "../format";
import { color, NAMES, ORDER, SHORT } from "../theme";

export default function Months() {
  const { date } = useParams();
  const nav = useNavigate();
  const info = useData<MonthInfo[]>("months.json");
  const met = useData<Metrics>("metrics.json");
  if (info === undefined || met === undefined) return <Loading h={480} />;
  const list = met ? info!.filter((m) => m.period === "holdout") : info!;
  if (!list.length) return <div className="empty">No months exported.</div>;
  const i = Math.max(0, list.findIndex((m) => m.date === date));
  const sel = date && list.some((m) => m.date === date) ? date : list[list.length - 1].date;
  const idx = list.findIndex((m) => m.date === sel);
  const gap = met?.gap_B_minus_A.per_month ?? {};
  const top = Math.max(1e-9, ...Object.values(gap).map(Math.abs));
  const go = (j: number) => nav(`/months/${list[Math.min(list.length - 1, Math.max(0, j))].date}`);
  void i;

  return (
    <>
      <SyntheticBanner />
      <section>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <h1 className="fig xl" style={{ margin: 0 }}>{monthLong(sel)}</h1>
          <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
            <button className="icon-btn" aria-label="Previous month" disabled={idx <= 0} onClick={() => go(idx - 1)}><ChevronLeft size={16} /></button>
            <button className="icon-btn" aria-label="Next month" disabled={idx >= list.length - 1} onClick={() => go(idx + 1)}><ChevronRight size={16} /></button>
          </div>
        </div>
        <div className="small" style={{ margin: "10px 0 18px" }}>
          {met ? "Each bar is one held-out month: how many APY points B paid above A (blue, up) or below it (grey, down). Click a bar to open the month."
            : "The holdout has not been scored, so only training and validation months are shown. Bar height is the number of eligible pools."}
        </div>
        <div className="monthbar" role="group" aria-label="Months">
          {list.map((m) => {
            const g = gap[m.date];
            const h = met ? Math.max(3, (Math.abs(g ?? 0) / top) * 44) : (m.eligible / Math.max(...list.map((x) => x.eligible))) * 88;
            return (
              <button key={m.date} className={m.date === sel ? "on" : ""} aria-pressed={m.date === sel}
                title={`${month(m.date)}${g != null ? `: B − A ${pts(g, 2)} points` : `: ${m.eligible} eligible pools`}`} onClick={() => nav(`/months/${m.date}`)}
                style={met ? { display: "grid", gridTemplateRows: "1fr 1fr", gridTemplateColumns: "100%" } : undefined}>
                {met ? (
                  <>
                    <div style={{ display: "flex", alignItems: "flex-end", width: "100%" }}>{(g ?? 0) >= 0 && <div className="b pos" style={{ height: h }} />}</div>
                    <div style={{ display: "flex", alignItems: "flex-start", width: "100%", borderTop: "1px solid var(--ink)" }}>{(g ?? 0) < 0 && <div className="b" style={{ height: h }} />}</div>
                  </>
                ) : <div className="b" style={{ height: h }} />}
              </button>
            );
          })}
        </div>
        <div className="monthticks">
          {list.map((m) => <span key={m.date} style={{ textAlign: "center" }}>{monthShort(m.date).slice(0, 1)}{monthShort(m.date) === "Jan" ? ` ${year(m.date).slice(2)}` : ""}</span>)}
        </div>
      </section>

      {met && <MonthFigures date={sel} met={met} />}
      <CloudCard date={sel} title={`Every eligible pool on 1 ${month(sel)}`} />
      {met && <Lists date={sel} k0={met.main_k} />}
    </>
  );
}

function MonthFigures({ date, met }: { date: string; met: Metrics }) {
  const monthlyC = useData<Columnar>("monthly.json");
  const jac = useData<Columnar>("jaccard.json");
  const by = useMemo(() => Object.fromEntries(rows<MonthlyRow>(monthlyC).filter((r) => String(r.decision_date).slice(0, 10) === date && r.k === met.main_k).map((r) => [r.approach, r])), [monthlyC, date, met.main_k]);
  const j = rows<{ decision_date: string; jaccard_A_B: number }>(jac).find((r) => String(r.decision_date).slice(0, 10) === date);
  const g = met.gap_B_minus_A.per_month[date];
  return (
    <div className="quad">
      {(["B", "A", "R2"] as const).map((a) => by[a] && (
        <div key={a}>
          <div className="label" style={{ display: "flex", gap: 8, alignItems: "center" }}><span className="swatch" style={{ background: color(a) }} />{SHORT[a]} paid</div>
          <div className="fig m" style={{ marginTop: 10 }}>{apy(by[a].mean_yield)}</div>
          <p>{pct(by[a].collapse_share)} of its picks collapsed. Precision@{met.main_k} {pct(by[a].precision_at_k)}.</p>
        </div>
      ))}
      <div>
        <div className="label">B against A this month</div>
        <div className={`fig m ${(g ?? 0) >= 0 ? "up" : "down"}`} style={{ marginTop: 10 }}>{pts(g, 2)}</div>
        <p>{j ? `The two lists shared ${Math.round(j.jaccard_A_B * 100)}% of their pools (Jaccard ${j.jaccard_A_B.toFixed(2)}).` : ""}</p>
      </div>
    </div>
  );
}

function Lists({ date, k0 }: { date: string; k0: number }) {
  const nav = useNavigate();
  const pools = usePools();
  const slC = useData<Columnar>("shortlists.json");
  const all = useMemo(() => rows<ListRow>(slC), [slC]);
  const [k, setK] = useState(k0);
  const [shown, setShown] = useState<string[]>(["B", "A", "C"]);
  if (slC === undefined || !pools) return <Loading h={300} />;
  const here = all.filter((r) => String(r.decision_date).slice(0, 10) === date && r.k === k);
  const inA = new Set(here.filter((r) => r.approach === "A").map((r) => r.p));
  const inB = new Set(here.filter((r) => r.approach === "B").map((r) => r.p));
  const present = ORDER.filter((a) => here.some((r) => r.approach === a));
  const ks = [...new Set(all.map((r) => r.k))].sort((a, b) => a - b);
  return (
    <Card level={2} title={`The lists for ${month(date)}`} sub="Advertised is the headline APY on the day before the 1st; paid is what the pool actually paid over the next 30 days."
      right={<><Segmented label="List size" options={ks} value={k} onChange={setK} format={(v) => `Top ${v}`} />
        <Chips options={present} value={shown} onChange={setShown} color={color} format={(a) => SHORT[a]} /></>}
      source={["reports/tables/shortlists.parquet"]}>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.min(3, shown.length)}, minmax(0, 1fr))`, gap: 32 }}>
        {ORDER.filter((a) => shown.includes(a)).map((a) => {
          const lst = here.filter((r) => r.approach === a).sort((x, y) => x.rank - y.rank);
          const model = a === "B" || a === "C" || a === "B_lin";
          return (
            <div key={a}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, borderTop: `3px solid ${color(a)}`, paddingTop: 10 }}>
                <div style={{ fontWeight: 650, fontSize: 16 }}>{NAMES[a]}</div>
                <div className="small" style={{ marginLeft: "auto" }}>{lst.filter((r) => r.y_collapse).length} of {lst.length} collapsed</div>
              </div>
              <div className="scroll" style={{ maxHeight: 640 }}>
                <table className="table fixed">
                  <colgroup><col style={{ width: 30 }} /><col /><col style={{ width: 78 }} /><col style={{ width: 84 }} /></colgroup>
                  <thead><tr><th>#</th><th>Pool</th><th className="r">{model ? "Expected" : "Advertised"}</th><th className="r">Paid</th></tr></thead>
                  <tbody>
                    {lst.map((r) => {
                      const p = pools[r.p];
                      const also = [a !== "A" && inA.has(r.p) && "A", a !== "B" && inB.has(r.p) && "B"].filter(Boolean).join(", ");
                      return (
                        <tr key={r.p} className="click" onClick={() => p && nav(`/pool/${p.pool_id}`)}>
                          <td className="small">{r.rank}</td>
                          <td><div className="pool-cell"><Avatar text={p?.symbol ?? "?"} seed={p?.project ?? ""} size={24} />
                            <div style={{ minWidth: 0 }}><div className="t">{p?.symbol ?? "?"}</div>
                              <div className="s">{p?.project}, {p?.chain}{also ? `, also ${also}` : ""}</div></div></div></td>
                          <td className="r">{model ? apy(r.yhat) : apy(r.apy_now)}{model && <div className="small" style={{ fontSize: 11.5 }}>adv. {apy(r.apy_now)}</div>}</td>
                          <td className="r">
                            <div style={{ fontWeight: 600, color: r.y_collapse ? "var(--down)" : undefined }}>{apy(r.y_yield)}</div>
                            {r.y_collapse ? <div style={{ fontSize: 11.5, color: "var(--down)" }}>collapsed</div>
                              : r.y_yield != null && <div className={`delta ${tone(r.y_yield - r.apy_now)}`} style={{ fontSize: 11.5 }} title="Paid minus advertised">{pts(r.y_yield - r.apy_now)}</div>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
