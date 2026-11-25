/* Pure functions over the exported data: no React, no UI. Pages compose these instead of filtering inline. */
import { ORDER } from "../domain/approaches";
import { d, dateKey } from "../domain/format";
import type { Measure } from "../domain/measures";
import type { CloudRow, Decision, History, LambdaRow, ListRow, Metrics, MonthlyRow, Selection, SummaryRow } from "./types";

export type Point = { x: Date; y: number | null };

/** month -> approach -> row, for one list size. */
export function monthlyIndex(monthly: MonthlyRow[], k: number) {
  const m = new Map<string, Record<string, MonthlyRow>>();
  for (const r of monthly) {
    if (r.k !== k) continue;
    const key = dateKey(r.decision_date);
    const cur = m.get(key) ?? {};
    cur[r.approach] = r;
    m.set(key, cur);
  }
  return m;
}

/** One time series per approach (in canonical order), aligned on the given months. */
export function measureSeries(index: Map<string, Record<string, MonthlyRow>>, months: string[], approaches: readonly string[], measure: Measure) {
  return ORDER.filter((a) => approaches.includes(a)).map((a) => ({
    key: a as string,
    points: months.map((t) => ({ x: d(t), y: index.get(t)?.[a]?.[measure] ?? null })) as Point[],
  }));
}

/** Summary rows at list size k, keyed by approach. */
export const summaryAt = (summary: SummaryRow[], k: number): Record<string, SummaryRow> =>
  Object.fromEntries(summary.filter((r) => r.k === k).map((r) => [r.approach, r]));

/** Months of a monthly table, sorted. */
export const monthsOf = (monthly: MonthlyRow[]) => [...new Set(monthly.map((r) => dateKey(r.decision_date)))].sort();

/** The locked λ's row of a λ table (keys are strings such as "2.0"). */
export function atLambda<T extends LambdaRow>(table: Record<string, T>, lambda: number): T | undefined {
  return Object.entries(table).find(([l]) => +l === lambda)?.[1];
}

/** B's validation-year result at its locked λ, and the rules' validation rows, for the sealed state. */
export function validationResult(sel: Selection) {
  const fs = sel.feature_sets[sel.chosen_feature_set];
  const B = fs ? atLambda(fs.lambda_table, fs.lambda) : undefined;
  const rules = Object.fromEntries(sel.rules_on_validation.map((r) => [r.approach, r])) as Record<string, SummaryRow>;
  return { B, rules, lambda: fs?.lambda };
}

/* ------------------------------------------------------------------ shortlists */
export function listsFor(all: ListRow[], date: string, k: number) {
  const here = all.filter((r) => r.k === k && dateKey(r.decision_date) === date);
  const by: Record<string, ListRow[]> = {};
  for (const r of here) (by[r.approach] ??= []).push(r);
  for (const a of Object.keys(by)) by[a].sort((x, y) => x.rank - y.rank);
  return { by, inA: new Set((by.A ?? []).map((r) => r.p)), inB: new Set((by.B ?? []).map((r) => r.p)) };
}
export const listSizes = (all: ListRow[]) => [...new Set(all.map((r) => r.k))].sort((a, b) => a - b);

/* ------------------------------------------------------------------ cloud */
export type Layer = "onlyA" | "onlyB" | "both" | "none";
export const layerOf = (r: CloudRow): Layer =>
  r.rank_A != null && r.rank_B != null ? "both" : r.rank_B != null ? "onlyB" : r.rank_A != null ? "onlyA" : "none";
export function layerCounts(rows: CloudRow[]): Record<Layer, number> {
  const c = { onlyA: 0, onlyB: 0, both: 0, none: 0 };
  for (const r of rows) c[layerOf(r)]++;
  return c;
}

/* ------------------------------------------------------------------ pool history */
export type DailyPoint = { x: Date; apy: number | null; base: number | null; reward: number | null; tvl: number | null };
export function dailyPoints(h: History | null | undefined): DailyPoint[] {
  if (!h) return [];
  const d0 = Date.parse(`${h.d0}T00:00:00Z`);
  return h.rows.map(([o, a, b, r, t]) => ({ x: new Date(d0 + o * 864e5), apy: a, base: b, reward: r, tvl: t }));
}
export const pickedBy = (dec: Decision, a: string) => (dec.picked_by ?? "").split(",").includes(a);

/* ------------------------------------------------------------------ gaps */
export const GAPS: { key: keyof Metrics; label: string }[] = [
  { key: "gap_B_minus_A", label: "B − A" }, { key: "gap_B_minus_R2", label: "B − R2" }, { key: "gap_R2_minus_A", label: "R2 − A" },
  { key: "gap_C_minus_A", label: "C − A" }, { key: "gap_B_lin_minus_A", label: "B lin − A" },
];
export const SENSITIVITY_NAMES: Record<string, string> = { no_apy_cap: "Without the 1,000% APY cap", min_tvl_10m: "Only pools with TVL ≥ $10M" };
export const sensitivityName = (n: string) => SENSITIVITY_NAMES[n] ?? n.replace(/_/g, " ");
