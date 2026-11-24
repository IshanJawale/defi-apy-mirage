import { useState } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { max } from "d3-array";
import { useData, type Index, type MonthInfo } from "../data";
import { Banner, Card, Loading, Stat, SyntheticBanner, useWidth } from "../components/ui";
import { day, int, month, monthShort, year } from "../format";

export default function DataPage() {
  const idx = useData<Index>("index.json");
  const months = useData<MonthInfo[]>("months.json");
  if (!idx || months === undefined) return <Loading h={420} />;
  const m = idx.manifest;
  return (
    <>
      <SyntheticBanner />
      <div className="grid g4">
        <Card><Stat label="Pools listed" value={int(m.pools_listed)} foot={`${int(m.pools_with_history)} with history`} /></Card>
        <Card><Stat label="Daily rows" value={int(m.daily_rows)} foot={`${day(m.first_date)} to ${day(m.last_date)}`} /></Card>
        <Card><Stat label="Histories that ended early" value={int(m.pools_whose_history_ended)} foot="last point > 7 days before the snapshot" /></Card>
        <Card><Stat label="Fetched" value={<span style={{ fontSize: 20 }}>{day(m.fetched_at.slice(0, 10))}</span>} foot={m.data_source} /></Card>
      </div>
      <Banner tone="warn" title="Survivorship bias.">
        The pool list holds pools alive at the snapshot ({day(m.snapshot_date)}). Only {int(m.pools_whose_history_ended)} of {int(m.pools_with_history)} listed
        pools have a history that ended early, so pools that died before the snapshot are almost all missing. Collapse rates are lower bounds,
        and a risk-loving rule such as A looks better in this backtest than it would have in reality.
      </Banner>
      <div className="grid g-main">
        <Card title="Eligible pools at each decision date" sub="TVL ≥ $1M on the last day before t, history ≥ 30 days, last point ≤ 7 days old"
          source={["data/work/<source>/panel.parquet"]}>
          <Eligible months={months ?? []} />
          {idx.visible_until && <div className="card-sub" style={{ marginTop: 6 }}>Holdout months are not exported until the holdout has been scored.</div>}
        </Card>
        <Card title="Sources" source={["data/frozen/MANIFEST.json"]}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div><b>DefiLlama yields API · pool list</b><div className="card-sub"><code>https://yields.llama.fi/pools</code> · pool ids and static descriptors only; every as-of-today field is dropped at load</div></div>
            <div><b>DefiLlama yields API · pool history</b><div className="card-sub"><code>https://yields.llama.fi/chart/&lt;pool_id&gt;</code> · daily TVL, APY, base APY, reward APY</div></div>
            <div className="card-sub">Free and keyless. {int(m.charts_on_disk)} histories on disk. Fetched {m.fetched_at.slice(0, 19).replace("T", " ")} UTC.</div>
          </div>
        </Card>
      </div>
      <Card flush title="Frozen files and the lock" sub="The holdout refuses to run if any of these hashes changes" source={["data/frozen/MANIFEST.json", "locks/<source>.lock.json"]}>
        <table className="table">
          <thead><tr><th style={{ paddingLeft: 22 }}>File</th><th style={{ paddingRight: 22 }}>SHA-256</th></tr></thead>
          <tbody>
            {Object.entries(m.files).map(([f, h]) => <tr key={f}><td style={{ paddingLeft: 22 }}>{f}</td><td style={{ paddingRight: 22 }}><code style={{ fontSize: 11.5 }}>{h}</code></td></tr>)}
            {idx.stamp && <tr><td style={{ paddingLeft: 22 }}>lock</td><td style={{ paddingRight: 22 }}><code style={{ fontSize: 11.5 }}>{idx.stamp.lock_sha256}</code></td></tr>}
          </tbody>
        </table>
        {idx.stamp && <div className="card-sub" style={{ padding: "10px 22px 0" }}>Holdout scored {idx.stamp.scored_at.slice(0, 19).replace("T", " ")} UTC. Git commit: {idx.stamp.git?.commit ?? "none recorded (the lock pins the SHA-256 of every source file instead)"}</div>}
      </Card>
    </>
  );
}

function Eligible({ months }: { months: MonthInfo[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const h = 280, m = { t: 10, r: 10, b: 26, l: 48 };
  const iw = Math.max(10, w - m.l - m.r), ih = h - m.t - m.b;
  const x = scaleBand<string>().domain(months.map((d) => d.date)).range([0, iw]).paddingInner(0.25);
  const y = scaleLinear().domain([0, max(months, (d) => d.eligible) ?? 1]).nice().range([ih, 0]);
  const col = { training: "var(--slate)", validation: "var(--s-R2)", holdout: "var(--s-B)" };
  const step = Math.max(1, Math.ceil(months.length / Math.max(2, Math.floor(iw / 64))));
  return (
    <div className="chart" ref={ref} style={{ height: h + 28 }}>
      <div style={{ display: "flex", gap: 14, fontSize: 12, color: "var(--ink-2)", marginBottom: 6 }}>
        {Object.entries(col).map(([k, c]) => <span key={k} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span className="dot" style={{ background: c }} />{k}</span>)}
      </div>
      {w > 0 && (
        <svg width={w} height={h}>
          <g transform={`translate(${m.l},${m.t})`}>
            {y.ticks(5).map((t) => <g key={t} className="tick" transform={`translate(0,${y(t)})`}><line x2={iw} /><text x={-10} dy="0.32em" textAnchor="end">{int(t)}</text></g>)}
            {months.map((d, i) => (
              <rect key={d.date} x={x(d.date)} y={y(d.eligible)} width={x.bandwidth()} height={ih - y(d.eligible)} rx={Math.min(3, x.bandwidth() / 2)}
                fill={col[d.period]} opacity={hover == null || hover === i ? 1 : 0.5} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
            ))}
            {months.map((d, i) => i % step === 0 && <text key={d.date} x={x(d.date)! + x.bandwidth() / 2} y={ih + 18} textAnchor="middle">{monthShort(d.date)} {year(d.date).slice(2)}</text>)}
          </g>
        </svg>
      )}
      {hover != null && (
        <div className="tooltip" style={{ left: m.l + x(months[hover].date)! + x.bandwidth() / 2, top: 28 + m.t + y(months[hover].eligible) }}>
          <div className="tt-title">{month(months[hover].date)}</div>
          <div className="tt-row"><span>Eligible pools</span><b>{int(months[hover].eligible)}</b></div>
          <div className="tt-row"><span>With a capped APY day</span><b>{int(months[hover].capped)}</b></div>
          <div className="tt-row"><span>Period</span><b>{months[hover].period}</b></div>
        </div>
      )}
    </div>
  );
}
