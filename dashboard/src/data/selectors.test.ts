import { describe, expect, it } from "vitest";
import {
  atLambda, dailyPoints, GAPS, layerCounts, layerOf, listSizes, listsFor, measureSeries, monthlyIndex, monthsOf, pickedBy,
  sensitivityName, summaryAt, validationResult,
} from "./selectors";
import { rows } from "./load";
import type { CloudRow, Decision, History, ListRow, MonthlyRow, Selection, SummaryRow } from "./types";

const mrow = (decision_date: string, approach: string, k: number, mean_yield: number): MonthlyRow =>
  ({ decision_date, approach, k, mean_yield, precision_at_k: 0.5, collapse_share: 0.1, collapse_share_end: 0.05, n_picked: k });

describe("rows (columnar decode)", () => {
  it("turns the exporter's column-oriented table into objects", () => {
    expect(rows({ cols: ["a", "b"], rows: [[1, "x"], [2, null]] })).toEqual([{ a: 1, b: "x" }, { a: 2, b: null }]);
  });
  it("returns [] for a missing or loading file", () => {
    expect(rows(null)).toEqual([]);
    expect(rows(undefined)).toEqual([]);
  });
});

describe("monthlyIndex", () => {
  const monthly = [
    mrow("2025-01-01", "B", 30, 10), mrow("2025-01-01", "A", 30, 8),
    mrow("2025-02-01T00:00:00", "B", 30, 12), // timestamps are trimmed to the ISO day
    mrow("2025-01-01", "B", 10, 99), // another list size: ignored
  ];
  it("indexes month -> approach -> row for one list size", () => {
    const ix = monthlyIndex(monthly, 30);
    expect([...ix.keys()]).toEqual(["2025-01-01", "2025-02-01"]);
    expect(ix.get("2025-01-01")?.B.mean_yield).toBe(10);
    expect(ix.get("2025-01-01")?.A.mean_yield).toBe(8);
    expect(ix.get("2025-02-01")?.B.mean_yield).toBe(12);
  });
  it("never mixes list sizes", () => {
    expect(monthlyIndex(monthly, 10).get("2025-01-01")?.B.mean_yield).toBe(99);
  });
});

describe("measureSeries", () => {
  const ix = monthlyIndex([mrow("2025-01-01", "A", 30, 8), mrow("2025-01-01", "B", 30, 10), mrow("2025-02-01", "B", 30, 12)], 30);
  const s = measureSeries(ix, ["2025-01-01", "2025-02-01"], ["A", "B"], "mean_yield");
  it("orders series canonically (B before A), not by the order requested", () => {
    expect(s.map((x) => x.key)).toEqual(["B", "A"]);
  });
  it("aligns every series on the given months and leaves gaps as null (never zero)", () => {
    expect(s[1].points.map((p) => p.y)).toEqual([8, null]);
    expect(s[0].points.map((p) => p.y)).toEqual([10, 12]);
    expect(s[0].points[0].x.toISOString()).toBe("2025-01-01T00:00:00.000Z");
  });
});

describe("summaryAt / monthsOf / atLambda", () => {
  const summary = [{ approach: "A", k: 30 }, { approach: "B", k: 30 }, { approach: "B", k: 10 }] as SummaryRow[];
  it("keys the summary at one list size", () => {
    expect(Object.keys(summaryAt(summary, 30)).sort()).toEqual(["A", "B"]);
    expect(Object.keys(summaryAt(summary, 10))).toEqual(["B"]);
  });
  it("lists distinct months in order", () => {
    expect(monthsOf([mrow("2025-02-01", "B", 30, 1), mrow("2025-01-01T00:00:00", "A", 30, 1), mrow("2025-02-01", "A", 30, 1)]))
      .toEqual(["2025-01-01", "2025-02-01"]);
  });
  it("finds the λ row although the JSON keys are strings like '2.0'", () => {
    const t = { "0.0": { mean_yield: 1, collapse_share: 0, precision_at_k: 0 }, "2.0": { mean_yield: 2, collapse_share: 0, precision_at_k: 0 } };
    expect(atLambda(t, 2)?.mean_yield).toBe(2);
    expect(atLambda(t, 5)).toBeUndefined();
  });
});

describe("validationResult (sealed state)", () => {
  it("returns B at its locked λ and the rules' validation rows", () => {
    const sel = {
      chosen_feature_set: "with_motifs",
      feature_sets: { with_motifs: { lambda: 40, lambda_table: { "20": { mean_yield: 1 }, "40": { mean_yield: 2 } } } },
      rules_on_validation: [{ approach: "A", mean_yield: 9 }],
    } as unknown as Selection;
    const r = validationResult(sel);
    expect(r.B?.mean_yield).toBe(2);
    expect(r.lambda).toBe(40);
    expect(r.rules.A.mean_yield).toBe(9);
  });
});

describe("shortlists", () => {
  const L = (approach: string, rank: number, p: number, k = 30, d = "2025-01-01"): ListRow =>
    ({ decision_date: d, approach, k, rank, p, score: 0, apy_now: 0, reward_share: 0, tvl_now: 0, y_yield: null, y_collapse: null });
  const all = [L("B", 2, 7), L("B", 1, 5), L("A", 1, 5), L("A", 2, 9), L("B", 1, 3, 10), L("B", 1, 4, 30, "2025-02-01")];
  it("groups one month's lists by approach, sorted by rank", () => {
    const { by } = listsFor(all, "2025-01-01", 30);
    expect(by.B.map((r) => r.p)).toEqual([5, 7]);
    expect(by.A.map((r) => r.p)).toEqual([5, 9]);
  });
  it("records which pools were in A's and B's lists (for 'also in')", () => {
    const { inA, inB } = listsFor(all, "2025-01-01", 30);
    expect([...inA].sort()).toEqual([5, 9]);
    expect([...inB].sort()).toEqual([5, 7]);
  });
  it("lists the available list sizes", () => {
    expect(listSizes(all)).toEqual([10, 30]);
  });
});

describe("cloud layers", () => {
  const c = (rank_A: number | null, rank_B: number | null) => ({ rank_A, rank_B }) as CloudRow;
  it("assigns each pool to exactly one layer", () => {
    expect(layerOf(c(1, 2))).toBe("both");
    expect(layerOf(c(null, 2))).toBe("onlyB");
    expect(layerOf(c(1, null))).toBe("onlyA");
    expect(layerOf(c(null, null))).toBe("none");
  });
  it("counts layers so that they add up to the month's pools", () => {
    const rs = [c(1, 2), c(null, 2), c(1, null), c(null, null), c(null, null)];
    const n = layerCounts(rs);
    expect(n).toEqual({ both: 1, onlyB: 1, onlyA: 1, none: 2 });
    expect(n.both + n.onlyA + n.onlyB + n.none).toBe(rs.length);
  });
});

describe("pool history", () => {
  it("turns day offsets from d0 into UTC dates and keeps nulls", () => {
    const h: History = { d0: "2025-01-30", rows: [[0, 5, 4, 1, 1e6], [3, null, null, null, 2e6]] };
    const pts = dailyPoints(h);
    expect(pts.map((p) => p.x.toISOString().slice(0, 10))).toEqual(["2025-01-30", "2025-02-02"]);
    expect(pts[1].apy).toBeNull();
    expect(pts[1].tvl).toBe(2e6);
    expect(dailyPoints(null)).toEqual([]);
  });
  it("reads 'picked by' as a set of approaches, not a substring", () => {
    const d = { picked_by: "B_lin,C" } as Decision;
    expect(pickedBy(d, "C")).toBe(true);
    expect(pickedBy(d, "B")).toBe(false); // 'B' is a substring of 'B_lin' but not a member
    expect(pickedBy({ picked_by: null } as Decision, "A")).toBe(false);
  });
});

describe("gap labels", () => {
  it("names the known sensitivity runs and falls back to a readable name", () => {
    expect(sensitivityName("no_apy_cap")).toBe("Without the 1,000% APY cap");
    expect(sensitivityName("some_new_run")).toBe("some new run");
  });
  it("lists B − A first (it is the headline comparison)", () => {
    expect(GAPS[0]).toEqual({ key: "gap_B_minus_A", label: "B − A" });
  });
});
