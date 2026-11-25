import { useMemo } from "react";
import { useApp } from "../app/AppContext";

/* WebGL cannot read CSS variables, so the 3D scenes resolve the same tokens the 2D charts use, once per theme.
   There is no second colour table to keep in sync. */
export function cssVar(name: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || "#888888";
}

const KEYS = {
  bg: "--stage-bg", grid: "--stage-grid", edge: "--stage-edge", ink: "--stage-ink", ink2: "--stage-ink-2",
  B: "--pt-B", A: "--pt-A", none: "--pt-none", both: "--pt-both", good: "--pt-good", bad: "--pt-bad",
  rampLo: "--ramp-lo", rampHi: "--ramp-hi", select: "--stage-select",
} as const;
export type StageColors = Record<keyof typeof KEYS, string>;

export function useStageColors(): StageColors {
  const { mode } = useApp();
  return useMemo(() => {
    void mode; // the theme attribute is applied before this render; recompute per mode
    return Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, cssVar(v)])) as StageColors;
  }, [mode]);
}
