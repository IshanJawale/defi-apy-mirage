import { createContext, useContext, useEffect, useState } from "react";

/* Every number the dashboard shows comes from JSON exported (copied, not computed) from the pipeline's files
   by scripts/export_data.py. The `src` path of each file is shown under the panel that uses it. */

export type Columnar = { cols: string[]; rows: unknown[][] };
export function rows<T = Record<string, any>>(c: Columnar | null | undefined): T[] {
  if (!c) return [];
  return c.rows.map((r) => Object.fromEntries(c.cols.map((k, i) => [k, r[i]])) as T);
}

export type Gap = {
  mean: number; ci95: [number, number]; months_won: number; months: number; wilcoxon_p: number | null;
  by_year: Record<string, number>; per_month: Record<string, number>;
};
export type SummaryRow = {
  approach: string; k: number; months: number; mean_yield: number; sd_yield: number; precision_at_k: number;
  collapse_share: number; collapse_share_end: number;
};
export type Metrics = {
  STAMP: { lock_sha256: string; git: { commit: string | null }; data_source: string; snapshot_date: string; scored_at: string;
    code_changed_since_lock?: string[] };
  holdout_months: string[]; main_k: number; summary: SummaryRow[];
  gap_B_minus_A: Gap; gap_B_minus_R2: Gap; gap_R2_minus_A: Gap; gap_C_minus_A: Gap; gap_B_lin_minus_A?: Gap;
  jaccard_A_B_mean: number;
  composition: { approach: string; median_reward_share: number; median_tvl_usd: number; stablecoin_share: number;
    median_headline_apy: number; top_chains: string[] }[];
  dropped_from_A: { pools: number; mean_yield: number; collapse_share: number };
  added_by_B?: { pools: number; mean_yield: number; collapse_share: number };
  selection: { feature_set: string; lambda: number; linear_lambda: number };
};
export type LambdaRow = { collapse_share: number; mean_yield: number; precision_at_k: number };
export type FeatureSet = {
  regressor: { num_leaves: number; min_data_in_leaf: number; spearman: number };
  classifier: { num_leaves: number; min_data_in_leaf: number; log_loss: number };
  lambda: number; lambda_table: Record<string, LambdaRow>;
  validation_precision_at_k: number; validation_mean_yield: number;
};
export type Selection = {
  chosen_feature_set: string; motifs_kept: boolean; data_source: string;
  feature_sets: Record<string, FeatureSet>;
  linear: { lambda: number; spearman: number; lambda_table: Record<string, LambdaRow> };
  rules_on_validation: SummaryRow[];
  folds: { train_before: string; months: string[] }[];
};
export type Index = {
  source: string; label: string; has_validation: boolean; has_holdout: boolean; holdout_start: string;
  validation_start: string; visible_until: string | null; main_k: number; k_values: number[]; lambda_grid: number[];
  histories: number; exported_at: string;
  manifest: { data_source: string; source_url: string; fetched_at: string; snapshot_date: string; pools_listed: number;
    charts_on_disk: number; pools_with_history: number; daily_rows: number; first_date: string; last_date: string;
    pools_whose_history_ended: number; files: Record<string, string> };
  stamp: Metrics["STAMP"] | null;
};
export type Pool = { pool_id: string; symbol: string | null; project: string; chain: string; stablecoin: boolean;
  exposure: string; first_seen: string; last_seen: string };
export type MonthInfo = { date: string; eligible: number; period: "training" | "validation" | "holdout"; capped: number };
export type CloudRow = {
  p: number; apy_now: number; apy_base_now: number | null; reward_share: number; tvl_now: number; apy_sd_30: number;
  tvl_chg_30: number; rank_apy: number; y_yield: number | null; y_collapse: boolean | null; y_good: boolean | null;
  motif?: number | null; yhat?: number | null; phat?: number | null; score_B?: number | null;
  rank_A?: number | null; rank_B?: number | null; rank_C?: number | null; rank_R2?: number | null;
};
export type ListRow = {
  decision_date: string; approach: string; k: number; rank: number; score: number; p: number; apy_now: number;
  reward_share: number; tvl_now: number; y_yield: number | null; y_collapse: boolean | null; yhat?: number | null; phat?: number | null;
};
export type MonthlyRow = { decision_date: string; approach: string; k: number; mean_yield: number; precision_at_k: number;
  collapse_share: number; collapse_share_end: number; n_picked: number };
export type History = { d0: string; rows: [number, number | null, number | null, number | null, number | null][]; decisions?: Columnar };
export type Motifs = { centroids: number[][]; profile: Columnar | null;
  info: Record<string, { algorithm: string; fit_rows: number; fit_seconds: number; cutoff: string }> | null;
  benchmark: { rows: number; e_means: { seconds: number; test_mse: number; epochs: number }; lloyd_25_iter: { seconds: number; test_mse: number } } | null };

// ------------------------------------------------------------------------------------------ app context
export type Mode = "dark" | "light";
export type AppCtx = { source: string; setSource: (s: string) => void; sources: string[]; mode: Mode; setMode: (m: Mode) => void };
export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

// ------------------------------------------------------------------------------------------ loading
const cache = new Map<string, Promise<unknown>>();
export function load<T>(path: string): Promise<T | null> {
  if (!cache.has(path)) {
    cache.set(path, fetch(`./data/${path}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return cache.get(path) as Promise<T | null>;
}

/** Load a file of the current source. `undefined` while loading, `null` if the file does not exist. */
export function useData<T>(file: string | null): T | null | undefined {
  const { source } = useApp();
  const path = file ? `${source}/${file}` : null;
  const [state, setState] = useState<{ path: string | null; value: T | null | undefined }>({ path, value: undefined });
  useEffect(() => {
    let live = true;
    if (!path) { setState({ path, value: null }); return; }
    setState((s) => (s.path === path ? s : { path, value: undefined }));
    load<T>(path).then((v) => live && setState({ path, value: v }));
    return () => { live = false; };
  }, [path]);
  return state.path === path ? state.value : undefined;
}

export const usePools = () => {
  const c = useData<Columnar>("pools.json");
  const [list, setList] = useState<Pool[] | undefined>(undefined);
  useEffect(() => setList(c ? rows<Pool>(c) : c === null ? [] : undefined), [c]);
  return list;
};

export const srcPath = (source: string, file: string) =>
  ({ frozen: { reports: "reports", work: "data/work/frozen", data: "data/frozen" },
     synthetic: { reports: "reports/synthetic", work: "data/work/synthetic", data: "data/synthetic" } } as const)[
    source as "frozen" | "synthetic"]?.[file as "reports"] ?? file;
