import { format } from "d3-format";
import { timeFormat, utcFormat } from "d3-time-format";

const f1 = format(",.1f");
const f2 = format(",.2f");
export const apy = (v: number | null | undefined, d = 1) => (v == null || Number.isNaN(v) ? "–" : `${d === 2 ? f2(v) : d === 0 ? format(",.0f")(v) : f1(v)}%`);
export const pts = (v: number | null | undefined, d = 1) =>
  v == null || Number.isNaN(v) ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${format(`,.${d}f`)(Math.abs(v))}`;
export const pct = (v: number | null | undefined, d = 0) => (v == null || Number.isNaN(v) ? "–" : format(`.${d}%`)(v));
export const int = format(",d");
const si = format("$.3~s");
export const usd = (v: number | null | undefined) => (v == null ? "–" : si(v).replace("G", "B"));
export const num = (v: number | null | undefined, d = 2) => (v == null || Number.isNaN(v) ? "–" : format(`,.${d}f`)(v));

const mY = utcFormat("%b %Y");
const mShort = utcFormat("%b");
const yShort = utcFormat("%Y");
const dFull = utcFormat("%d %b %Y");
export const d = (s: string | Date) => (typeof s === "string" ? new Date(s + (s.length === 10 ? "T00:00:00Z" : "")) : s);
export const month = (s: string | Date) => mY(d(s));
export const monthLong = (s: string | Date) => utcFormat("%B %Y")(d(s));
export const monthShort = (s: string | Date) => mShort(d(s));
export const year = (s: string | Date) => yShort(d(s));
export const day = (s: string | Date) => dFull(d(s));
export const localTime = timeFormat("%d %b %Y, %H:%M");

export const tone = (v: number | null | undefined) => (v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "");
