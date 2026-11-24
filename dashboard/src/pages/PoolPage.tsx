import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { rows, useData, usePools, type History, type Index } from "../data";
import { Avatar, Card, Loading, Segmented, Stat, SyntheticBanner } from "../components/ui";
import { LineChart, type Marker } from "../charts/LineChart";
import { apy, day, month, monthShort, pct, usd, year } from "../format";
import { color, SHORT } from "../theme";

type Dec = { decision_date: string; apy_now: number; reward_share: number; tvl_now: number; rank_apy: number; y_yield: number | null;
  y_collapse: boolean | null; yhat?: number | null; phat?: number | null; picked_by?: string | null };
const RANGES = ["3M", "6M", "1Y", "2Y", "All"] as const;
const DAYS: Record<(typeof RANGES)[number], number> = { "3M": 92, "6M": 183, "1Y": 366, "2Y": 731, All: 1e9 };

export default function PoolPage() {
  const { id } = useParams();
  const pools = usePools();
  const idx = useData<Index>("index.json");
  const hist = useData<History>(id ? `history/${id}.json` : null);
  const [range, setRange] = useState<(typeof RANGES)[number]>("All");
  const [view, setView] = useState<"APY" | "Breakdown">("APY");
  const [capped, setCapped] = useState(true);
  const pool = pools?.find((p) => p.pool_id === id);

  const pts = useMemo(() => {
    if (!hist) return [];
    const d0 = Date.parse(hist.d0 + "T00:00:00Z");
    return hist.rows.map(([o, a, b, r, t]) => ({ x: new Date(d0 + o * 864e5), apy: a, base: b, reward: r, tvl: t }));
  }, [hist]);
  const decisions = useMemo(() => rows<Dec>(hist?.decisions), [hist]);
  if (!pools || hist === undefined || !idx) return <Loading h={420} />;
  if (!pool) return <Card><div className="empty">Pool {id} is not in this data source.</div></Card>;
  const cap = (idx as Index & { config?: { cleaning?: { apy_cap?: number | null } } }).config?.cleaning?.apy_cap ?? 1000;
  const rawMax = Math.max(0, ...pts.map((p) => p.apy ?? 0));
  const over = rawMax > cap;
  const clip = (v: number | null) => (v == null ? null : capped && over ? Math.min(v, cap) : v);
  const last = pts[pts.length - 1];
  const cut = last ? +last.x - DAYS[range] * 864e5 : 0;
  const vis = pts.filter((p) => +p.x >= cut);
  const first = vis.find((p) => p.apy != null);
  const change = last?.apy != null && first?.apy != null ? (clip(last.apy) as number) - (clip(first.apy) as number) : null;
  const markers: Marker[] = decisions.filter((d) => d.picked_by && Date.parse(d.decision_date) >= cut).flatMap((d) =>
    (d.picked_by as string).split(",").filter((a) => a === "A" || a === "B").slice(0, 1).map((a) => ({
      x: new Date(d.decision_date + "T00:00:00Z"), color: color(d.picked_by!.includes("B") ? "B" : a),
      label: `Picked by ${d.picked_by!.split(",").join(" and ")} on ${month(d.decision_date)}`,
    })));

  return (
    <>
      <SyntheticBanner />
      <Link to="/months" className="card-sub" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><ArrowLeft size={14} /> Back to months</Link>
      <div className="grid g-main">
        <Card>
          <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 18 }}>
            <Avatar text={pool.symbol ?? "?"} seed={pool.project} size={48} />
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>{pool.symbol ?? "?"}</div>
              <div className="card-sub">{pool.project} on {pool.chain} {pool.stablecoin && <span className="pill accent" style={{ marginLeft: 6 }}>stablecoin</span>}
                <span className="pill" style={{ marginLeft: 6 }}>{pool.exposure}</span></div>
            </div>
          </div>
          {!hist ? (
            <div className="empty">This pool's daily history was not exported. Run <code>npm run data -- --all-histories</code> to export every pool.</div>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
                <Stat big label={`Headline APY on ${day(last.x)}`} value={apy(last.apy, 2)}
                  delta={change != null ? { text: `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(2)} pts over ${range === "All" ? "the history" : range}`, tone: change >= 0 ? "up" : "down" } : undefined} />
                <div style={{ marginLeft: "auto", display: "flex", gap: 32, flexWrap: "wrap" }}>
                  <Segmented options={["APY", "Breakdown"] as const} value={view} onChange={setView} />
                  <Segmented options={RANGES} value={range} onChange={setRange} />
                </div>
              </div>
              <div style={{ marginTop: 14 }}>
                <LineChart height={300} smooth endLabels={view === "Breakdown"} area={view === "APY" ? "apy" : undefined} markers={markers}
                  xFormat={(x) => `${monthShort(x)} ${year(x).slice(2)}`} yFormat={(v) => `${v.toFixed(v < 10 ? 1 : 0)}%`} tooltipTitle={(x) => day(x)}
                  series={view === "APY"
                    ? [{ key: "apy", label: "APY", color: "var(--s-B)", points: vis.map((p) => ({ x: p.x, y: clip(p.apy) })) }]
                    : [{ key: "apy", label: "Headline", color: "var(--ink)", width: 1.6, points: vis.map((p) => ({ x: p.x, y: clip(p.apy) })) },
                       { key: "base", label: "Base", color: "#1baf7a", points: vis.map((p) => ({ x: p.x, y: clip(p.base) })) },
                       { key: "reward", label: "Reward", color: "#e87ba4", points: vis.map((p) => ({ x: p.x, y: clip(p.reward) })) }]} />
              </div>
              {over && (
                <div className="small" style={{ marginTop: 6 }}>
                  This pool's daily APY reached {apy(rawMax, 0)}. {capped ? `The chart caps it at ${apy(cap, 0)}, as the pipeline does before computing anything.` : "Showing the raw values."}{" "}
                  <button className="chip on" style={{ display: "inline", textDecoration: "underline", padding: 0 }} onClick={() => setCapped(!capped)}>
                    {capped ? "Show the raw values" : `Cap at ${apy(cap, 0)}`}</button>
                </div>
              )}
              <div className="stat-label" style={{ margin: "16px 0 4px" }}>TVL (log scale)</div>
              <LineChart height={150} smooth endLabels={false} yLog area="tvl" markers={markers}
                xFormat={(x) => `${monthShort(x)} ${year(x).slice(2)}`} yFormat={(v) => usd(v)} tooltipTitle={(x) => day(x)}
                series={[{ key: "tvl", label: "TVL", color: "var(--slate)", width: 1.6, points: vis.map((p) => ({ x: p.x, y: p.tvl })) }]} />
              {idx.visible_until && <div className="card-sub" style={{ marginTop: 8 }}>History is cut at {day(idx.visible_until)}: the holdout is sealed.</div>}
              <div className="source">From data/frozen/pool_daily.parquet{markers.length > 0 && ". The triangles mark the decision dates on which A or B picked this pool."}</div>
            </>
          )}
        </Card>
        <Card title="About this pool">
          <div className="grid g2" style={{ gap: 16 }}>
            <Stat label="First seen" value={<span style={{ fontSize: 18 }}>{day(pool.first_seen)}</span>} />
            <Stat label="Last seen" value={<span style={{ fontSize: 18 }}>{day(pool.last_seen)}</span>} />
            <Stat label="TVL, latest point" value={<span style={{ fontSize: 18 }}>{usd(last?.tvl)}</span>} />
            <Stat label="Months eligible" value={<span style={{ fontSize: 18 }}>{decisions.length}</span>} />
            <Stat label="Times picked by A" value={<span style={{ fontSize: 18 }}>{decisions.filter((d) => d.picked_by?.split(",").includes("A")).length}</span>} />
            <Stat label="Times picked by B" value={<span style={{ fontSize: 18 }}>{decisions.filter((d) => d.picked_by?.split(",").includes("B")).length}</span>} />
          </div>
          <div className="card-sub" style={{ marginTop: 18 }}>Pool id <code style={{ fontSize: 11 }}>{pool.pool_id}</code></div>
        </Card>
      </div>

      {decisions.length > 0 && (
        <Card flush title="At each decision date" sub="Left: what was known before t. Right: what happened in the next 30 days." source={["data/work/<source>/panel.parquet", "reports/tables/predictions.parquet"]}>
          <div className="scroll" style={{ maxHeight: 520 }}>
            <table className="table">
              <thead><tr>
                <th style={{ paddingLeft: 22 }}>Decision date</th><th className="r">APY at t</th><th className="r">Reward share</th><th className="r">TVL at t</th>
                <th className="r">APY percentile</th><th className="r">Predicted</th><th className="r">P(collapse)</th><th>Picked by</th>
                <th className="r">Realised APY</th><th className="r" style={{ paddingRight: 22 }}>Outcome</th>
              </tr></thead>
              <tbody>
                {[...decisions].reverse().map((d) => (
                  <tr key={d.decision_date}>
                    <td style={{ paddingLeft: 22 }}>{month(d.decision_date)}</td>
                    <td className="r">{apy(d.apy_now, 2)}</td><td className="r">{pct(d.reward_share)}</td><td className="r">{usd(d.tvl_now)}</td>
                    <td className="r">{pct(d.rank_apy)}</td><td className="r">{apy(d.yhat, 2)}</td><td className="r">{pct(d.phat, 1)}</td>
                    <td>{d.picked_by ? d.picked_by.split(",").map((a) => <span key={a} className="pill" style={{ marginRight: 4, color: color(a) }}>{SHORT[a] ?? a}</span>) : <span style={{ color: "var(--slate)" }}>–</span>}</td>
                    <td className="r"><b>{apy(d.y_yield, 2)}</b></td>
                    <td className="r" style={{ paddingRight: 22 }}>{d.y_collapse == null ? "–" : d.y_collapse ? <span className="pill down">collapsed</span> : <span className="pill up">held</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
