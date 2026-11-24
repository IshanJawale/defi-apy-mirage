import { color, NAMES, ORDER, SHORT } from "./theme";
import type { Gap, MonthlyRow, Pool } from "./data";
import type { Series } from "./charts/LineChart";
import { d } from "./format";

export type Measure = "mean_yield" | "precision_at_k" | "collapse_share";
export const MEASURES: Record<Measure, { label: string; fmt: (v: number) => string; axis: (v: number) => string }> = {
  mean_yield: { label: "Realised APY", fmt: (v) => `${v.toFixed(1)}%`, axis: (v) => `${v}%` },
  precision_at_k: { label: "Precision@K", fmt: (v) => `${(v * 100).toFixed(1)}%`, axis: (v) => `${Math.round(v * 100)}%` },
  collapse_share: { label: "Collapse share", fmt: (v) => `${(v * 100).toFixed(1)}%`, axis: (v) => `${Math.round(v * 100)}%` },
};

export function seriesFor(monthly: MonthlyRow[], k: number, measure: Measure, approaches: string[]): Series[] {
  return ORDER.filter((a) => approaches.includes(a)).map((a) => ({
    key: a, label: SHORT[a], color: color(a), width: a === "B" ? 2.6 : 2,
    points: monthly.filter((r) => r.k === k && r.approach === a).sort((x, y) => x.decision_date.localeCompare(y.decision_date))
      .map((r) => ({ x: d(r.decision_date), y: r[measure] })),
  }));
}

/** A fixed rule on the bootstrap interval; never a judgement call. */
export function verdict(g: Gap, a: string, b: string): { tone: "up" | "down" | "warn"; title: string; text: string } {
  const [lo, hi] = g.ci95;
  const iv = `[${lo >= 0 ? "+" : ""}${lo.toFixed(2)}, ${hi >= 0 ? "+" : ""}${hi.toFixed(2)}]`;
  if (lo > 0) return { tone: "up", title: `${a} beat ${b}.`, text: `The 95% interval for the mean monthly gap, ${iv} APY points, lies above zero.` };
  if (hi < 0) return { tone: "down", title: `${a} did worse than ${b}.`, text: `The 95% interval for the mean monthly gap, ${iv} APY points, lies below zero.` };
  return { tone: "warn", title: `No reliable difference between ${a} and ${b}.`, text: `The 95% interval, ${iv} APY points, includes zero.` };
}

export const poolName = (p?: Pool | null) => (p ? `${p.symbol ?? "?"}` : "?");
export const poolSub = (p?: Pool | null) => (p ? `${p.project} · ${p.chain}` : "");
export const fullName = (a: string) => `${SHORT[a]} · ${NAMES[a]}`;
