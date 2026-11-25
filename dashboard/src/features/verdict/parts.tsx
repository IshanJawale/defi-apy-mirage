import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { scaleLinear } from "d3-scale";
import type { Composition, Metrics, MonthlyRow, SummaryRow } from "../../data/types";
import { color, NAMES, ORDER, SHORT, seriesStyle } from "../../domain/approaches";
import { apy, int, month, pct, pts, usd } from "../../domain/format";
import { Sparkline } from "../../charts/Sparkline";
import { PairedBars } from "../../charts/Bars";
import { ApproachKey, tableCss as t } from "../../ui/misc";
import { btnClass } from "../../ui/controls";
import v from "./verdict.module.css";

/** A gap's 95% interval drawn against zero, small enough to sit under a figure. */
export function CiBar({ lo, hi, mean }: { lo: number; hi: number; mean: number }) {
  const pad = (Math.max(hi, 0) - Math.min(lo, 0)) * 0.08;
  const domain: [number, number] = [Math.min(lo, 0) - pad, Math.max(hi, 0) + pad];
  const w = 220, h = 22;
  const x = scaleLinear().domain(domain).range([6, w - 6]);
  return (
    <svg className={v.ci} width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img"
      aria-label={`95% interval ${pts(lo, 2)} to ${pts(hi, 2)}, mean ${pts(mean, 2)}`}>
      <line x1={x(0)} x2={x(0)} y1={2} y2={h - 2} stroke="var(--rule-strong)" vectorEffect="non-scaling-stroke" />
      <line x1={x(lo)} x2={x(hi)} y1={h / 2} y2={h / 2} stroke="var(--s-B)" strokeWidth={3} vectorEffect="non-scaling-stroke" />
      <circle cx={x(mean)} cy={h / 2} r={4.5} fill="var(--s-B)" stroke="var(--bg)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** What B threw out of A's list against what it put in, from the pipeline's own swap accounting. */
export function Swap({ met }: { met: Metrics }) {
  const d = met.dropped_from_A, a = met.added_by_B;
  if (!a) return null;
  return (
    <div>
      <p className={v.exploreText}>
        Across the holdout, B left out <b>{int(d.pools)}</b> of A's pool-months and put <b>{int(a.pools)}</b> of its own in their place.
        The two groups paid differently and collapsed at {Math.abs(a.collapse_share - d.collapse_share) < 0.02 ? "similar" : "different"} rates.
      </p>
      <PairedBars rows={[
        { key: "y", label: "Realised APY over the next 30 days", values: [
          { key: "d", label: "Dropped from A", v: d.mean_yield, color: color("A"), text: apy(d.mean_yield) },
          { key: "a", label: "Added by B", v: a.mean_yield, color: color("B"), text: apy(a.mean_yield) }] },
        { key: "c", label: "Collapsed within 30 days", values: [
          { key: "d", label: "Dropped from A", v: d.collapse_share, color: color("A"), text: pct(d.collapse_share, 1) },
          { key: "a", label: "Added by B", v: a.collapse_share, color: color("B"), text: pct(a.collapse_share, 1) }] },
      ]} />
    </div>
  );
}

/** What each list looked like on the decision dates (medians over the holdout). */
export function CompositionTable({ rows }: { rows: Composition[] }) {
  const by = Object.fromEntries(rows.map((r) => [r.approach, r]));
  return (
    <div className={t.wrap}>
      <table className={`${t.table} ${t.sticky}`}>
        <thead><tr><th>List</th><th className={t.r}>Headline APY</th><th className={t.r}>TVL</th><th className={t.r}>Reward share</th><th className={t.r}>Stablecoins</th><th>Top chains</th></tr></thead>
        <tbody>
          {ORDER.filter((a) => by[a]).map((a) => {
            const r = by[a];
            return (
              <tr key={a}>
                <td><ApproachKey a={a} /></td>
                <td className={t.r}>{apy(r.median_headline_apy, 0)}</td>
                <td className={t.r}>{usd(r.median_tvl_usd)}</td>
                <td className={t.r}>{pct(r.median_reward_share)}</td>
                <td className={t.r}>{pct(r.stablecoin_share, 1)}</td>
                <td className={v.chains}>{r.top_chains.join(", ")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Every approach at the main list size, with its month-by-month shape. */
export function ApproachTable({ sk, k, monthly, months }: { sk: Record<string, SummaryRow>; k: number; monthly: Map<string, Record<string, MonthlyRow>>; months: string[] }) {
  return (
    <div className={t.wrap}>
      <table className={`${t.table} ${t.sticky}`}>
        <thead><tr><th>Approach</th><th>Month by month</th><th className={t.r}>Paid</th><th className={t.r}>Against A</th><th className={t.r}>Collapsed</th><th className={t.r}>Precision@{k}</th></tr></thead>
        <tbody>
          {ORDER.filter((a) => sk[a]).map((a) => {
            const vals = months.map((m) => monthly.get(m)?.[a]?.mean_yield).filter((x): x is number => x != null);
            const dl = a === "A" || !sk.A ? null : sk[a].mean_yield - sk.A.mean_yield;
            const st = seriesStyle(a);
            return (
              <tr key={a}>
                <td><ApproachKey a={a} /></td>
                <td><Sparkline values={vals} color={st.color} dash={st.dash} width={132} height={30} label={`${NAMES[a]} month by month`} /></td>
                <td className={`${t.r} ${t.strong}`}>{apy(sk[a].mean_yield)}</td>
                <td className={t.r}>{dl == null ? <span className={t.muted}>baseline</span> : <span className={dl > 0 ? t.up : dl < 0 ? t.down : ""}>{pts(dl)}</span>}</td>
                <td className={t.r}>{pct(sk[a].collapse_share, 1)}</td>
                <td className={t.r}>{pct(sk[a].precision_at_k, 1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ExploreLink({ date, text }: { date: string; text: string }) {
  return (
    <div className={v.explore}>
      <div>
        <div className={v.exploreTitle}>See any month pool by pool</div>
        <p className={v.exploreText}>{text}</p>
      </div>
      <Link to={`/explore/${date}`} viewTransition className={btnClass("primary")}>Open {month(date)} in the Explorer <ArrowRight size={15} /></Link>
    </div>
  );
}

export const shortName = (a: string) => `${SHORT[a]}, ${NAMES[a].toLowerCase()}`;
