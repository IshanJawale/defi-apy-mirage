import type { CloudRow, Metrics, MonthlyRow, Pool } from "../../data/types";
import type { Layer } from "../../data/selectors";
import { apy, pct, pts, usd } from "../../domain/format";
import type { CloudView } from "../../three/OpportunityCloud";
import { Button, Segmented } from "../../ui/controls";
import { useOpenPool } from "../../app/navigation";
import e from "./explorer.module.css";
import t from "./inspector.module.css";

const railTable = t.table, up = t.up, down = t.down;

export const LAYERS: { key: Layer; label: string; dot: string }[] = [
  { key: "onlyB", label: "Only B picked it", dot: "var(--pt-B)" },
  { key: "onlyA", label: "Only A picked it", dot: "var(--pt-A)" },
  { key: "both", label: "Both picked it", dot: "var(--pt-both)" },
  { key: "none", label: "Not picked", dot: "var(--pt-none)" },
];

/** The rail beside the 3D stage: the month's figures, how to colour and filter the cloud, and the pool under the pointer. */
export function Inspector({ date, met, by, jaccard, view, setView, hasPicks, layers, setLayers, counts, active, pools }: {
  date: string; met: Metrics | null; by: Record<string, MonthlyRow>; jaccard: number | null; view: CloudView; setView: (v: CloudView) => void;
  hasPicks: boolean; layers: Record<Layer, boolean>; setLayers: (l: Record<Layer, boolean>) => void; counts: Record<Layer, number>;
  active: CloudRow | null; pools: Pool[];
}) {
  const openPool = useOpenPool();
  const g = met?.gap_B_minus_A.per_month[date];
  const pool = active ? pools[active.p] : null;
  return (
    <aside className={e.rail} aria-label="Month details and cloud controls">
      {met && (
        <div className={e.railBlock}>
          <div className={e.railTitle}>This month, top {met.main_k}</div>
          <table className={railTable}>
            <tbody>
              {(["B", "A", "R2"] as const).filter((a) => by[a]).map((a) => (
                <tr key={a}>
                  <th scope="row"><span className={`${e.ldot} ${t.inlineDot}`} style={{ background: `var(--s-${a})` }} />{a} paid</th>
                  <td><b>{apy(by[a].mean_yield)}</b></td>
                  <td>{pct(by[a].collapse_share)} collapsed</td>
                </tr>
              ))}
              {g != null && <tr><th scope="row">B − A</th><td><b className={g >= 0 ? up : down}>{pts(g, 2)}</b></td><td>APY points</td></tr>}
              {jaccard != null && <tr><th scope="row">Overlap</th><td><b>{Math.round(jaccard * 100)}%</b></td><td>Jaccard {jaccard.toFixed(2)}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <div className={e.railBlock}>
        <div className={e.railTitle}>Colour pools by</div>
        {hasPicks
          ? <Segmented label="Colour pools by" options={["picks", "outcome"] as CloudView[]} value={view} onChange={setView} format={(o) => (o === "picks" ? "Who picked it" : "What it paid next")} />
          : <p className={e.legendText}>Outcomes only: the holdout's picks are not exported until it is scored.</p>}
        {view === "picks" && hasPicks ? (
          <div className={e.layers} role="group" aria-label="Show or hide groups of pools">
            {LAYERS.map((l) => (
              <button key={l.key} type="button" className={e.layer} aria-pressed={layers[l.key]} onClick={() => setLayers({ ...layers, [l.key]: !layers[l.key] })}>
                <span className={e.ldot} style={{ background: l.dot }} />{l.label}<span className={e.lcount}>{counts[l.key].toLocaleString()}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className={e.layers}>
            <span className={e.layer}><span className={e.ldot} style={{ background: "var(--pt-good)" }} />Paid at least the month's median, no collapse</span>
            <span className={e.layer}><span className={e.ldot} style={{ background: "var(--pt-bad)" }} />Collapsed within 30 days</span>
            <span className={e.layer}><span className={e.ldot} style={{ background: "var(--pt-none)" }} />Neither</span>
            <p className={e.legendText}>Larger spheres paid more over the next 30 days.</p>
          </div>
        )}
      </div>
      <div className={`${e.railBlock} ${e.pointing}`} aria-live="polite">
        <div className={e.railTitle}>Pool under the pointer</div>
        {active && pool ? (
          <>
            <div className={e.pointName}>{pool.symbol ?? "?"}</div>
            <div className={e.pointSub}>{pool.project} · {pool.chain}{pool.stablecoin ? " · stablecoin" : ""}</div>
            <div className={e.pointRow}><span>Headline APY at t</span><b>{apy(active.apy_now)}</b></div>
            <div className={e.pointRow}><span>TVL at t</span><b>{usd(active.tvl_now)}</b></div>
            <div className={e.pointRow}><span>Reward share</span><b>{pct(active.reward_share)}</b></div>
            {active.yhat != null && <div className={e.pointRow}><span>Model: expected APY</span><b>{apy(active.yhat)}</b></div>}
            {active.phat != null && <div className={e.pointRow}><span>Model: P(collapse)</span><b>{pct(active.phat, 1)}</b></div>}
            <div className={e.pointRow}><span>Paid, next 30 days</span><b className={active.y_collapse ? down : ""}>{apy(active.y_yield)}{active.y_collapse ? " · collapsed" : ""}</b></div>
            {(active.rank_A != null || active.rank_B != null) && <div className={e.pointRow}><span>Picked</span>
              <b>{[active.rank_A != null && `A #${active.rank_A}`, active.rank_B != null && `B #${active.rank_B}`].filter(Boolean).join(" · ")}</b></div>}
            <Button onClick={() => openPool(pool.pool_id)}>Open pool history</Button>
          </>
        ) : <p className={e.pointEmpty}>Point at a sphere, or tap one on a touch screen, to read it here.</p>}
      </div>
    </aside>
  );
}
