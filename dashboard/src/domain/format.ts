import { format } from "d3-format";
import { utcFormat } from "d3-time-format";

/* Number and date formatting. Every figure on screen passes through one of these. */
const isNil = (v: number | null | undefined): v is null | undefined => v == null || Number.isNaN(v);
const f0 = format(",.0f"), f1 = format(",.1f"), f2 = format(",.2f");
export const DASH = "–";

/** An APY value in percent (the data stores 12.3 for 12.3%). */
export const apy = (v: number | null | undefined, d = 1) => (isNil(v) ? DASH : `${(d === 0 ? f0 : d === 2 ? f2 : f1)(v)}%`);
/** A signed difference in APY points, with a true minus sign. */
export const pts = (v: number | null | undefined, d = 1) =>
  isNil(v) ? DASH : `${v > 0 ? "+" : v < 0 ? "−" : ""}${format(`,.${d}f`)(Math.abs(v))}`;
/** A share 0..1 as a percentage. */
export const pct = (v: number | null | undefined, d = 0) => (isNil(v) ? DASH : format(`.${d}%`)(v));
/** A signed change in percentage points from two shares. */
export const pp = (v: number | null | undefined, d = 1) => (isNil(v) ? DASH : `${pts(v * 100, d)} pp`);
export const int = (v: number | null | undefined) => (isNil(v) ? DASH : format(",d")(Math.round(v)));
const si = format("$.3~s");
export const usd = (v: number | null | undefined) => (isNil(v) ? DASH : si(v).replace("G", "B"));
export const num = (v: number | null | undefined, d = 2) => (isNil(v) ? DASH : format(`,.${d}f`)(v));

/** Dates in the data are ISO days; parse them as UTC midnight. */
export const d = (s: string | Date) => (typeof s === "string" ? new Date(s.length === 10 ? `${s}T00:00:00Z` : s) : s);
/** Decision dates sometimes arrive as full timestamps; this is the one place that trims them. */
export const dateKey = (s: unknown) => String(s).slice(0, 10);
const fmt = (spec: string) => { const f = utcFormat(spec); return (s: string | Date) => f(d(s)); };
export const month = fmt("%b %Y");
export const monthLong = fmt("%B %Y");
export const monthShort = fmt("%b");
export const monthTick = (s: string | Date) => `${monthShort(s)} ’${fmt("%y")(s)}`;
export const year = fmt("%Y");
export const day = fmt("%-d %b %Y");
export const stamp = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

export const tone = (v: number | null | undefined): "up" | "down" | "" => (isNil(v) || v === 0 ? "" : v > 0 ? "up" : "down");
