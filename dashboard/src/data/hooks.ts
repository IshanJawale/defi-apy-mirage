import { useMemo } from "react";
import { useData, useRows } from "./load";
import type { CloudRow, History, Index, JaccardRow, LambdaSummaryRow, ListRow, Metrics, MonthInfo, MonthlyRow, Motifs, Pool, Selection } from "./types";

/* One hook per exported file, so pages ask for data by meaning rather than by path. */
export const useIndex = () => useData<Index>("index.json");
export const useMetrics = () => useData<Metrics>("metrics.json");
export const useSelection = () => useData<Selection>("selection.json");
export const useMonths = () => useData<MonthInfo[]>("months.json");
export const useSensitivity = () => useData<Record<string, Metrics>>("sensitivity.json");
export const useMotifs = () => useData<Motifs>("motifs.json");
export const useMonthly = () => useRows<MonthlyRow>("monthly.json");
export const useShortlists = () => useRows<ListRow>("shortlists.json");
export const useJaccard = () => useRows<JaccardRow>("jaccard.json");
export const useLambdaSummary = () => useRows<LambdaSummaryRow>("lambda_summary.json");
export const usePools = () => useRows<Pool>("pools.json");
export const useMonthCloud = (date: string | null) => useRows<CloudRow>(date ? `months/${date}.json` : null);
export const usePoolHistory = (id: string | null) => useData<History>(id ? `history/${id}.json` : null);

/** pool_id -> index into pools.json (the `p` column of every other file). */
export function usePoolIndex(pools: Pool[] | null | undefined) {
  return useMemo(() => new Map((pools ?? []).map((p, i) => [p.pool_id, i])), [pools]);
}
