import { useMemo, useState } from "react";
import { rows as decode } from "../../data/load";
import { useIndex, usePoolHistory, usePools } from "../../data/hooks";
import { dailyPoints, pickedBy } from "../../data/selectors";
import type { Decision, Pool } from "../../data/types";
import { color, SHORT } from "../../domain/approaches";
import { apy, day, month, monthTick, pct, pts, usd } from "../../domain/format";
import { TimeSeries, type TSMarker } from "../../charts/TimeSeries";
import { Drawer } from "../../ui/Drawer";
import { Figure, Ledger } from "../../ui/Ledger";
import { Button, Segmented, Tag } from "../../ui/controls";
import { Eyebrow, Section } from "../../ui/Section";
import { EmptyState, Skeleton } from "../../ui/states";
import { tableCss as t } from "../../ui/misc";
import p from "./pool.module.css";

const RANGES = ["3M", "6M", "1Y", "2Y", "All"] as const;
type Range = (typeof RANGES)[number];
const DAYS: Record<Range, number> = { "3M": 92, "6M": 183, "1Y": 366, "2Y": 731, All: Infinity };

export default function PoolDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const pools = usePools();
  const pool = pools?.find((x) => x.pool_id === id);
  return (
    <Drawer title={pool ? `${pool.symbol ?? "Pool"} on ${pool.project}` : "Pool"} onClose={onClose}>
      {pools === undefined ? <Skeleton h={480} /> : !pool ? <EmptyState title="Pool not found">Pool {id} is not in this data source.</EmptyState> : <PoolDetail pool={pool} />}
    </Drawer>
  );
}

function PoolDetail({ pool }: { pool: Pool }) {
  const idx = useIndex();
  const hist = usePoolHistory(pool.pool_id);
  const [range, setRange] = useState<Range>("All");
  const [view, setView] = useState<"APY" | "Breakdown">("APY");
  const [capped, setCapped] = useState(true);
  const all = useMemo(() => dailyPoints(hist), [hist]);
  const decisions = useMemo(() => decode<Decision>(hist?.decisions), [hist]);

  const head = (
    <header className={p.head}>
      <Eyebrow>Pool</Eyebrow>
      <h2 className={p.name}>{pool.symbol ?? "?"}</h2>
      <p className={p.sub}>{pool.project} on {pool.chain}</p>
      <div className={p.tags}>{pool.stablecoin && <Tag>stablecoin</Tag>}<Tag>{pool.exposure}</Tag></div>
    </header>
  );
  if (hist === undefined || !idx) return <>{head}<Skeleton h={360} /></>;
  if (!hist) return <>{head}<EmptyState title="History not exported">This pool's daily history was not exported. Run <code>npm run data -- --all-histories</code> to export every pool.</EmptyState></>;

  const cap = idx.config?.cleaning?.apy_cap ?? 1000;
  const rawMax = Math.max(0, ...all.map((q) => q.apy ?? 0));
  const over = rawMax > cap;
  const clip = (v: number | null) => (v == null ? null : capped && over ? Math.min(v, cap) : v);
  const last = all[all.length - 1];
  const cut = last ? +last.x - DAYS[range] * 864e5 : -Infinity;
  const vis = all.filter((q) => +q.x >= cut);
  const first = vis.find((q) => q.apy != null);
  const change = last?.apy != null && first?.apy != null ? (clip(last.apy) as number) - (clip(first.apy) as number) : null;
  const markers: TSMarker[] = decisions.filter((d) => d.picked_by && Date.parse(d.decision_date) >= cut && (pickedBy(d, "A") || pickedBy(d, "B"))).map((d) => ({
    x: new Date(`${d.decision_date}T00:00:00Z`), color: color(pickedBy(d, "B") ? "B" : "A"),
    label: `Picked by ${(d.picked_by as string).split(",").map((a) => SHORT[a] ?? a).join(" and ")} on ${month(d.decision_date)}`,
  }));
  const xf = (x: Date) => monthTick(x);
  const apySeries = view === "APY"
    ? [{ key: "apy", label: "Headline APY", color: "var(--ink)", width: 1.75, points: vis.map((q) => ({ x: q.x, y: clip(q.apy) })) }]
    : [{ key: "apy", label: "Headline", color: "var(--ink)", width: 1.5, points: vis.map((q) => ({ x: q.x, y: clip(q.apy) })) },
       { key: "base", label: "Base", color: "var(--up)", width: 2, points: vis.map((q) => ({ x: q.x, y: clip(q.base) })) },
       { key: "reward", label: "Reward", color: "var(--s-R2)", width: 2, dash: "5 3", points: vis.map((q) => ({ x: q.x, y: clip(q.reward) })) }];

  return (
    <>
      {head}
      <div className={p.stack}>
        <Ledger cols={2}>
          <Figure strong size="l" label={`Headline APY on ${day(last.x)}`} value={apy(last.apy, 2)}
            foot={change != null ? <span className={change >= 0 ? p.up : p.down}>{pts(change, 2)} pts over {range === "All" ? "the history" : `the last ${range}`}</span> : undefined} />
          <Figure strong size="l" label="TVL, latest point" value={usd(last.tvl)} />
        </Ledger>

        <div className={p.controls}>
          <Segmented label="Series" options={["APY", "Breakdown"] as const} value={view} onChange={setView} />
          <Segmented label="Range" options={RANGES} value={range} onChange={setRange} />
        </div>
        <TimeSeries series={apySeries} height={300} smooth areaKey={view === "APY" ? "apy" : undefined} markers={markers}
          xFormat={xf} yFormat={(v) => `${v.toFixed(v < 10 ? 1 : 0)}%`} vFormat={(v) => apy(v, 2)} tooltipTitle={(x) => day(x)}
          yTitle="APY, %" label={`${pool.symbol} daily APY`} endLabels={view === "APY" ? "off" : "auto"} />
        {over && (
          <p className={p.note}>
            This pool's daily APY reached {apy(rawMax, 0)}. {capped ? `The chart caps it at ${apy(cap, 0)}, as the pipeline does before computing anything.` : "Showing the raw values."}{" "}
            <Button variant="link" onClick={() => setCapped(!capped)}>{capped ? "Show the raw values" : `Cap at ${apy(cap, 0)}`}</Button>
          </p>
        )}
        <TimeSeries series={[{ key: "tvl", label: "TVL", color: "var(--ink-2)", width: 1.5, points: vis.map((q) => ({ x: q.x, y: q.tvl })) }]} height={170} logY smooth
          areaKey="tvl" markers={markers} xFormat={xf} yFormat={usd} tooltipTitle={(x) => day(x)} yTitle="TVL, USD (log scale)" label={`${pool.symbol} daily TVL`} endLabels="off" />
        {markers.length > 0 && <p className={p.note}>Triangles under the axis mark the decision dates on which A (ink) or B (pink) picked this pool.</p>}
        {idx.visible_until && <p className={p.note}>History is cut at {day(idx.visible_until)}: the holdout is sealed.</p>}

        <Ledger cols={3}>
          <Figure size="s" label="First seen" value={day(pool.first_seen)} />
          <Figure size="s" label="Last seen" value={day(pool.last_seen)} />
          <Figure size="s" label="Months eligible" value={decisions.length} />
          <Figure size="s" label="Times picked by A" value={decisions.filter((d) => pickedBy(d, "A")).length} />
          <Figure size="s" label="Times picked by B" value={decisions.filter((d) => pickedBy(d, "B")).length} />
          <Figure size="s" label="Pool id" value={<code className={p.id}>{pool.pool_id}</code>} />
        </Ledger>

        {decisions.length > 0 && (
          <Section level={3} title="At each decision date" deck="Left of the rule: what was known before t. Right: what happened in the next 30 days."
            source={["data/work/<source>/panel.parquet", "reports/tables/predictions.parquet"]}>
            <div className={t.wrap}>
              <table className={`${t.table} ${t.sticky}`}>
                <thead><tr>
                  <th>Decision</th><th className={t.r}>APY at t</th><th className={t.r}>Reward</th><th className={t.r}>TVL at t</th><th className={t.r}>APY pctl</th>
                  <th className={t.r}>Expected</th><th className={`${t.r} ${p.rule}`}>P(collapse)</th><th>Picked by</th><th className={t.r}>Paid</th><th className={t.r}>Outcome</th>
                </tr></thead>
                <tbody>
                  {[...decisions].reverse().map((d) => (
                    <tr key={d.decision_date}>
                      <td>{month(d.decision_date)}</td>
                      <td className={t.r}>{apy(d.apy_now, 2)}</td><td className={t.r}>{pct(d.reward_share)}</td><td className={t.r}>{usd(d.tvl_now)}</td>
                      <td className={t.r}>{pct(d.rank_apy)}</td><td className={t.r}>{apy(d.yhat, 2)}</td><td className={`${t.r} ${p.rule}`}>{pct(d.phat, 1)}</td>
                      <td>{d.picked_by ? d.picked_by.split(",").map((a) => SHORT[a] ?? a).join(", ") : <span className={t.muted}>–</span>}</td>
                      <td className={`${t.r} ${t.strong}`}>{apy(d.y_yield, 2)}</td>
                      <td className={t.r}>{d.y_collapse == null ? "–" : d.y_collapse ? <Tag tone="down">collapsed</Tag> : <Tag tone="up">held</Tag>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        )}
      </div>
    </>
  );
}
