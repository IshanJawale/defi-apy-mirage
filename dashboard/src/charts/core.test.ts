import { describe, expect, it } from "vitest";
import { distinctFormat, dodge, labelWidth, T, xTickCount } from "./core";

describe("dodge (label collision avoidance)", () => {
  it("leaves labels that are already apart where they are", () => {
    expect(dodge([0, 50, 100], 10)).toEqual([0, 50, 100]);
  });
  it("pushes overlapping labels apart by at least the gap, keeping their order", () => {
    const out = dodge([100, 102, 101], 18);
    const sorted = [...out].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(18 - 1e-9);
    expect(out[0]).toBeLessThan(out[2]); // input order 100 < 101 < 102 is preserved
    expect(out[2]).toBeLessThan(out[1]);
  });
  it("pulls the stack back up when it would run past the bottom", () => {
    const out = dodge([95, 96, 97], 10, 0, 100);
    expect(Math.max(...out)).toBeLessThanOrEqual(100);
  });
});

describe("tick label helpers", () => {
  it("sizes a margin from the widest label", () => {
    expect(labelWidth(["1%", "100%"])).toBe(Math.ceil(4 * T.glyph));
    expect(labelWidth([])).toBe(0);
  });
  it("fits fewer x ticks in less room, never fewer than two", () => {
    expect(xTickCount(1000)).toBeGreaterThan(xTickCount(400));
    expect(xTickCount(10)).toBe(2);
  });
  it("adds decimals when a narrow range would print the same tick twice", () => {
    const ticks = [177, 177.5, 178];
    const fmt = (v: number) => `${v.toFixed(0)}%`;
    const out = distinctFormat(ticks, fmt, (v, dec) => `${v.toFixed(dec)}%`);
    expect(new Set(ticks.map(out)).size).toBe(ticks.length);
    expect(distinctFormat([0, 50, 100], fmt, () => "x")).toBe(fmt); // already distinct: unchanged
  });
});
