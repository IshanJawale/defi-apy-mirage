/* The opportunity cloud's coordinate system, unchanged from the analysis: every eligible pool of one month, placed only
   by what was known before the decision date. x = headline APY at t on a log scale, clamped to 0.01%–1,000%;
   y = TVL at t on a log scale, clamped to $1M–$10B; z = the reward share of the APY, 0–1. Pure, so it is unit-tested. */
import type { AxesSpec, Vec3 } from "./axisLayout";

export const HX = 6, HY = 4.2, HZ = 6;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const xOf = (apyPct: number) => clamp(((Math.log10(Math.max(apyPct, 0.01)) + 2) / 5) * 2 - 1, -1, 1) * HX;
export const yOf = (tvl: number) => clamp(((Math.log10(Math.max(tvl, 1e6)) - 6) / 4) * 2 - 1, -1, 1) * HY;
export const zOf = (share: number | null) => (clamp(share ?? 0, 0, 1) * 2 - 1) * HZ;
export const cloudPosition = (r: { apy_now: number; tvl_now: number; reward_share: number | null }): Vec3 =>
  [xOf(r.apy_now), yOf(r.tvl_now), zOf(r.reward_share)];

const pct = (v: number) => `${Math.round(v * 100)}%`;
export const CLOUD_AXES: AxesSpec = {
  half: [HX, HY, HZ],
  x: { title: "Headline APY at t (log)", short: "APY (log)", ticks: ([[0.01, "≤0.01%"], [0.1, "0.1%", true], [1, "1%"], [10, "10%", true], [100, "100%"], [1000, "≥1,000%"]] as const)
    .map(([v, l, minor]) => ({ at: xOf(v), label: l, minor: !!minor })) },
  y: { title: "TVL at t (log)", short: "TVL (log)", ticks: ([[1e6, "$1M"], [1e7, "$10M", true], [1e8, "$100M"], [1e9, "$1B", true], [1e10, "≥$10B"]] as const)
    .map(([v, l, minor]) => ({ at: yOf(v), label: l, minor: !!minor })) },
  z: { title: "Reward share of APY", short: "Reward share", ticks: [0, 0.25, 0.5, 0.75, 1].map((v) => ({ at: zOf(v), label: pct(v), minor: v === 0.25 || v === 0.75 })) },
};
