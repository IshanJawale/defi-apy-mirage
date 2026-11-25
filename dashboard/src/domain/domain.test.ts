import { describe, expect, it } from "vitest";
import { apy, d, dateKey, day, DASH, int, month, monthTick, num, pct, pp, pts, tone, usd } from "./format";
import { MEASURES, verdict } from "./measures";
import { BLURB, MODELS, NAMES, ORDER, SHORT, seriesStyle } from "./approaches";
import type { Gap } from "../data/types";

describe("number formatting", () => {
  it("formats APY (stored as percent) with grouping", () => {
    expect(apy(177.598)).toBe("177.6%");
    expect(apy(1234.5, 0)).toBe("1,235%");
    expect(apy(5.567, 2)).toBe("5.57%");
  });
  it("signs differences with a true minus and a plus", () => {
    expect(pts(5.57, 2)).toBe("+5.57");
    expect(pts(-0.23, 2)).toBe("−0.23");
    expect(pts(0)).toBe("0.0");
  });
  it("formats shares and percentage-point changes", () => {
    expect(pct(0.174, 1)).toBe("17.4%");
    expect(pct(0.5)).toBe("50%");
    expect(pp(-0.012)).toBe("−1.2 pp");
  });
  it("formats dollars with B for billions, not G", () => {
    expect(usd(1.55e6)).toBe("$1.55M");
    expect(usd(2.3e9)).toBe("$2.3B");
  });
  it("prints a dash, never 0 or NaN, for missing values", () => {
    for (const f of [apy, pts, pct, int, usd, num] as ((v: number | null) => string)[]) {
      expect(f(null)).toBe(DASH);
      expect(f(Number.NaN)).toBe(DASH);
    }
  });
  it("classifies sign for colouring", () => {
    expect(tone(2)).toBe("up");
    expect(tone(-2)).toBe("down");
    expect(tone(0)).toBe("");
    expect(tone(null)).toBe("");
  });
});

describe("dates", () => {
  it("parses ISO days as UTC midnight so months never shift with the viewer's time zone", () => {
    expect(d("2025-01-01").toISOString()).toBe("2025-01-01T00:00:00.000Z");
    expect(month("2025-01-01")).toBe("Jan 2025");
    expect(monthTick("2026-10-01")).toBe("Oct ’26");
    expect(day("2025-03-07")).toBe("7 Mar 2025");
  });
  it("trims timestamps to the ISO day in one place", () => {
    expect(dateKey("2025-06-01T00:00:00")).toBe("2025-06-01");
    expect(dateKey("2025-06-01")).toBe("2025-06-01");
  });
});

describe("verdict (a fixed rule on the 95% interval)", () => {
  const g = (lo: number, hi: number) => ({ mean: (lo + hi) / 2, ci95: [lo, hi] }) as Gap;
  it("says B beat A only when the whole interval is above zero", () => {
    const v = verdict(g(2.89, 8.51), "B", "A");
    expect(v.tone).toBe("up");
    expect(v.title).toBe("B beat A");
    expect(v.text).toContain("[+2.89, +8.51]");
  });
  it("says B did worse when the whole interval is below zero", () => {
    expect(verdict(g(-0.44, -0.06), "B", "A").tone).toBe("down");
  });
  it("refuses to call it when the interval includes zero", () => {
    const v = verdict(g(-1, 2), "B", "A");
    expect(v.tone).toBe("warn");
    expect(v.title).toBe("No reliable difference between B and A");
  });
  it("treats an interval that touches zero as not reliable", () => {
    expect(verdict(g(0, 3), "B", "A").tone).toBe("warn");
  });
});

describe("measures", () => {
  it("formats shares as percentages and yields as percent values", () => {
    expect(MEASURES.precision_at_k.fmt(0.826)).toBe("82.6%");
    expect(MEASURES.mean_yield.fmt(177.6)).toBe("177.6%");
  });
});

describe("approaches", () => {
  it("names, abbreviates and describes every approach", () => {
    for (const a of ORDER) {
      expect(NAMES[a]).toBeTruthy();
      expect(SHORT[a]).toBeTruthy();
      expect(BLURB[a]).toBeTruthy();
    }
  });
  it("gives every approach a distinct style (colour or dash), and models the pink family", () => {
    const keys = ORDER.map((a) => `${seriesStyle(a).color}|${seriesStyle(a).dash ?? ""}`);
    expect(new Set(keys).size).toBe(ORDER.length);
    expect([...MODELS].every((a) => seriesStyle(a).color.startsWith("var(--s-"))).toBe(true);
    expect(seriesStyle("B").width).toBeGreaterThan(seriesStyle("A").width); // the protagonist is drawn strongest
  });
  it("falls back to a neutral style for an unknown approach", () => {
    expect(seriesStyle("Z").color).toBe("var(--ink-3)");
  });
});
