/* Shapes of the JSON written by scripts/export_data.py. Every number the dashboard shows is copied from these files. */
export type Columnar = { cols: string[]; rows: unknown[][] };

export type Gap = {
  mean: number; ci95: [number, number]; months_won: number; months: number; wilcoxon_p: number | null;
  by_year: Record<string, number>; per_month: Record<string, number>;
};
export type SummaryRow = {
  approach: string; k: number; months: number; mean_yield: number; sd_yield: number; precision_at_k: number;
  collapse_share: number; collapse_share_end: number; mean_headline?: number;
};
export type Composition = {
  approach: string; median_reward_share: number; median_tvl_usd: number; stablecoin_share: number; median_headline_apy: number; top_chains: string[];
};
export type SwapSide = { pools: number; mean_yield: number; collapse_share: number };
export type Stamp = {
  lock_sha256: string; git: { commit: string | null } | null; data_source: string; snapshot_date: string; scored_at: string; code_changed_since_lock?: string[];
};
export type Metrics = {
  STAMP: Stamp;
  holdout_months: string[]; main_k: number; summary: SummaryRow[];
  gap_B_minus_A: Gap; gap_B_minus_R2: Gap; gap_R2_minus_A: Gap; gap_C_minus_A: Gap; gap_B_lin_minus_A?: Gap;
  jaccard_A_B_mean: number;
  composition: Composition[];
  dropped_from_A: SwapSide;
  added_by_B?: SwapSide;
  selection: { feature_set: string; lambda: number; linear_lambda: number };
};
export type GapKey = "gap_B_minus_A" | "gap_B_minus_R2" | "gap_R2_minus_A" | "gap_C_minus_A" | "gap_B_lin_minus_A";

export type LambdaRow = { collapse_share: number; mean_yield: number; precision_at_k: number; mean_headline?: number };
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
export type MotifConfig = { k: number; nepochs: number; window_days: number; stride_days: number; max_fit_rows: number; seed: number };
export type Index = {
  source: string; label: string; has_validation: boolean; has_holdout: boolean; holdout_start: string;
  validation_start: string; visible_until: string | null; main_k: number; k_values: number[]; lambda_grid: number[];
  histories: number; exported_at: string;
  manifest: { data_source: string; source_url: string; fetched_at: string; snapshot_date: string; pools_listed: number;
    charts_on_disk: number; pools_with_history: number; daily_rows: number; first_date: string; last_date: string;
    pools_whose_history_ended: number; files: Record<string, string> };
  stamp: Stamp | null;
  config?: { motifs?: MotifConfig; cleaning?: { apy_cap?: number | null }; min_tvl_usd?: number; horizon_days?: number };
};
export type Pool = { pool_id: string; symbol: string | null; project: string; chain: string; stablecoin: boolean;
  exposure: string; first_seen: string; last_seen: string };
export type Period = "training" | "validation" | "holdout";
export type MonthInfo = { date: string; eligible: number; period: Period; capped: number };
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
export type LambdaSummaryRow = SummaryRow & { lambda: number };
export type JaccardRow = { decision_date: string; jaccard_A_B: number };
export type History = { d0: string; rows: [number, number | null, number | null, number | null, number | null][]; decisions?: Columnar };
export type Decision = { decision_date: string; apy_now: number; reward_share: number; tvl_now: number; rank_apy: number; y_yield: number | null;
  y_collapse: boolean | null; yhat?: number | null; phat?: number | null; picked_by?: string | null };
export type MotifProfile = { motif_id: number; rows: number; collapse_rate: number; median_yield: number; mean_yield: number };
export type MotifExample = { pool_id: string; date: string; window_days: number; apy_pct: number[]; tvl_usd: number[]; vector: number[];
  motif_id: number; distance: number };
export type Motifs = {
  centroids: number[][]; profile: Columnar | null;
  info: Record<string, { algorithm: string; fit_rows: number; fit_seconds: number; cutoff: string }> | null;
  benchmark: { rows: number; e_means: { seconds: number; test_mse: number; epochs: number }; lloyd_25_iter: { seconds: number; test_mse: number } } | null;
  example?: MotifExample | null;
};
