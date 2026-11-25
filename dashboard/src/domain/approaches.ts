/* The six approaches. Colour follows the approach on every page, never its position in a filter:
   models are the pink family (B solid, C dashed, B lin dotted), rules are ink (A), signal blue (R2) and grey (R1). */
export const ORDER = ["B", "A", "R2", "C", "R1", "B_lin"] as const;
export type Approach = (typeof ORDER)[number];

export const NAMES: Record<string, string> = {
  A: "Top headline APY",
  R1: "Largest TVL",
  R2: "Top base APY, TVL ≥ $10M",
  B: "Model",
  C: "Model, diversified",
  B_lin: "Model, linear",
};
export const SHORT: Record<string, string> = { A: "A", R1: "R1", R2: "R2", B: "B", C: "C", B_lin: "B lin" };
export const BLURB: Record<string, string> = {
  A: "The naive rule: the 30 highest advertised APYs. The required baseline.",
  R1: "The most established pools: the 30 largest by TVL.",
  R2: "The strongest one-line rule: highest base APY among pools with at least $10M.",
  B: "LightGBM predicted yield minus λ × predicted collapse probability.",
  C: "B, filled greedily with at most 3 pools per project and 10 per chain.",
  B_lin: "Ridge + logistic regression on the same information: the simpler check.",
};
export const MODELS = new Set(["B", "C", "B_lin"]);

/** CSS variable of an approach's colour; resolves per theme. */
export const color = (a: string) => `var(--s-${a})`;

export type SeriesStyle = { color: string; width: number; dash?: string };
const STYLE: Record<string, SeriesStyle> = {
  B: { color: color("B"), width: 2.75 },
  A: { color: color("A"), width: 2 },
  R2: { color: color("R2"), width: 1.75 },
  C: { color: color("C"), width: 2, dash: "7 4" },
  R1: { color: color("R1"), width: 1.5 },
  B_lin: { color: color("B_lin"), width: 1.75, dash: "2 3" },
};
export const seriesStyle = (a: string): SeriesStyle => STYLE[a] ?? { color: "var(--ink-3)", width: 1.5 };
export const fullName = (a: string) => `${SHORT[a]} · ${NAMES[a]}`;
