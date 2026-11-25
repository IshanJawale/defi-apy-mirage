import type { Gap } from "../data/types";

export type Measure = "mean_yield" | "precision_at_k" | "collapse_share";
export const MEASURES: Record<Measure, { label: string; title: string; fmt: (v: number) => string; axis: (v: number) => string; zero: boolean }> = {
  mean_yield: { label: "Realised APY", title: "Realised APY over the next 30 days, %", fmt: (v) => `${v.toFixed(1)}%`, axis: (v) => `${v}%`, zero: true },
  precision_at_k: { label: "Precision@K", title: "Share of picks that were good", fmt: (v) => `${(v * 100).toFixed(1)}%`, axis: (v) => `${Math.round(v * 100)}%`, zero: false },
  collapse_share: { label: "Collapse share", title: "Share of picks that collapsed within 30 days", fmt: (v) => `${(v * 100).toFixed(1)}%`, axis: (v) => `${Math.round(v * 100)}%`, zero: true },
};

export type Verdict = { tone: "up" | "down" | "warn"; title: string; text: string };
/** A fixed rule on the bootstrap interval of the mean monthly gap; never a judgement call. */
export function verdict(g: Gap, a: string, b: string): Verdict {
  const [lo, hi] = g.ci95;
  const s = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;
  const iv = `[${s(lo)}, ${s(hi)}]`;
  if (lo > 0) return { tone: "up", title: `${a} beat ${b}`, text: `The 95% interval for the mean monthly gap, ${iv} APY points, lies above zero.` };
  if (hi < 0) return { tone: "down", title: `${a} did worse than ${b}`, text: `The 95% interval for the mean monthly gap, ${iv} APY points, lies below zero.` };
  return { tone: "warn", title: `No reliable difference between ${a} and ${b}`, text: `The 95% interval, ${iv} APY points, includes zero.` };
}
