// Approaches keep one colour on every page: colour follows the approach, never its rank in a filter.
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

/** CSS variable for an approach's colour; resolves per theme. */
export const color = (a: string) => `var(--s-${a})`;

// Concrete hex values for WebGL (three.js cannot read CSS variables).
const HEX = {
  dark: { B: "#3987e5", A: "#d95926", R2: "#c3c2b7", C: "#8a8983", R1: "#5f5e5a", B_lin: "#5f5e5a", up: "#0ca30c", down: "#e66767", muted: "#5c5c61", ink: "#f0efec" },
  light: { B: "#2a78d6", A: "#eb6834", R2: "#3b3b3b", C: "#8c8c8c", R1: "#b4b4b4", B_lin: "#b4b4b4", up: "#0ca30c", down: "#d03b3b", muted: "#cfcfcf", ink: "#111111" },
};
export type Mode = "dark" | "light";
export const hex = (mode: Mode, key: keyof (typeof HEX)["dark"]) => HEX[mode][key];

/** A stable colour for a chain or project avatar (hash -> hue, fixed lightness/chroma). */
export function hashColor(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return `oklch(0.62 0.13 ${h % 360})`;
}
