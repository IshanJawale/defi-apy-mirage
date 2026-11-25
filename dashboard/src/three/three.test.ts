import { describe, expect, it } from "vitest";
import { CLOUD_AXES, cloudPosition, HX, HY, HZ, xOf, yOf, zOf } from "./cloudScale";
import { OFFSET, placeAxisLabels, type AxesSpec, type Vec3 } from "./axisLayout";

describe("opportunity cloud coordinates (the analysis' encoding)", () => {
  it("maps headline APY on a log scale: 0.01% to −HX, 1,000% to +HX, each decade an equal step", () => {
    expect(xOf(0.01)).toBeCloseTo(-HX);
    expect(xOf(1000)).toBeCloseTo(HX);
    const step = xOf(10) - xOf(1);
    expect(xOf(100) - xOf(10)).toBeCloseTo(step);
    expect(step).toBeCloseTo((2 * HX) / 5);
  });
  it("clamps APY outside 0.01%–1,000% to the box (and zero or negative APY to the floor)", () => {
    expect(xOf(5000)).toBeCloseTo(HX);
    expect(xOf(0)).toBeCloseTo(-HX);
    expect(xOf(-3)).toBeCloseTo(-HX);
  });
  it("maps TVL on a log scale from $1M to $10B, clamped", () => {
    expect(yOf(1e6)).toBeCloseTo(-HY);
    expect(yOf(1e10)).toBeCloseTo(HY);
    expect(yOf(1e8)).toBeCloseTo(0);
    expect(yOf(5e10)).toBeCloseTo(HY);
    expect(yOf(1e3)).toBeCloseTo(-HY);
  });
  it("maps reward share linearly 0–1 and treats a missing share as 0", () => {
    expect(zOf(0)).toBeCloseTo(-HZ);
    expect(zOf(0.5)).toBeCloseTo(0);
    expect(zOf(1)).toBeCloseTo(HZ);
    expect(zOf(null)).toBeCloseTo(-HZ);
    expect(zOf(1.4)).toBeCloseTo(HZ);
  });
  it("places a pool from its three values", () => {
    const [x, y, z] = cloudPosition({ apy_now: 10, tvl_now: 1e7, reward_share: 0.25 });
    expect(x).toBeCloseTo(xOf(10));
    expect(y).toBeCloseTo(yOf(1e7));
    expect(z).toBeCloseTo(zOf(0.25));
  });
  it("puts every axis tick inside the box, in increasing order", () => {
    for (const [axis, h] of [[CLOUD_AXES.x, HX], [CLOUD_AXES.y, HY], [CLOUD_AXES.z, HZ]] as const) {
      const at = axis.ticks.map((t) => t.at);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(Math.min(...at)).toBeGreaterThanOrEqual(-h - 1e-9);
      expect(Math.max(...at)).toBeLessThanOrEqual(h + 1e-9);
    }
  });
  it("labels the clamped ends so readers know the axis is capped", () => {
    expect(CLOUD_AXES.x.ticks[0].label).toBe("≤0.01%");
    expect(CLOUD_AXES.x.ticks.at(-1)!.label).toBe("≥1,000%");
    expect(CLOUD_AXES.y.ticks.at(-1)!.label).toBe("≥$10B");
  });
});

describe("3D axis label placement", () => {
  const spec: AxesSpec = {
    half: [6, 4, 6],
    x: { title: "Long x title", short: "X", ticks: [{ at: -6, label: "x0" }, { at: 0, label: "x1", minor: true }, { at: 6, label: "x2" }] },
    y: { title: "Long y title", short: "Y", ticks: [{ at: -4, label: "y0" }, { at: 0, label: "y1", minor: true }, { at: 4, label: "y2" }] },
    z: { title: "Long z title", short: "Z", ticks: [{ at: -6, label: "z0" }, { at: 0, label: "z1", minor: true }, { at: 6, label: "z2" }] },
  };
  const ticks = (o: Vec3, compact = false) => placeAxisLabels(spec, o, compact).filter((l) => l.kind === "tick");
  const titles = (o: Vec3, compact = false) => placeAxisLabels(spec, o, compact).filter((l) => l.kind === "title");

  it("puts tick labels on the edges facing the camera, whichever octant it is in", () => {
    for (const o of [[1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1]] as Vec3[]) {
      for (const l of ticks(o).filter((t) => t.key.startsWith("axx"))) expect(Math.sign(l.pos[2])).toBe(o[2]);
      for (const l of ticks(o).filter((t) => t.key.startsWith("axz"))) expect(Math.sign(l.pos[0])).toBe(o[0]);
    }
  });
  it("drops the z tick at the front corner, where the x axis ends", () => {
    expect(ticks([1, 1, 1]).map((t) => t.text)).not.toContain("z2");
    expect(ticks([1, 1, -1]).map((t) => t.text)).not.toContain("z0");
  });
  it("drops the y tick at floor level, beside the x axis' near end", () => {
    expect(ticks([1, 1, 1]).map((t) => t.text)).not.toContain("y0"); // camera above: the floor is at −hy
    expect(ticks([1, -1, 1]).map((t) => t.text)).not.toContain("y2"); // camera below: the floor is at +hy
  });
  it("never stacks two tick labels on the same spot", () => {
    for (const o of [[1, 1, 1], [-1, -1, 1], [1, -1, -1], [-1, 1, -1]] as Vec3[]) {
      const ls = ticks(o);
      for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
        const dist = Math.hypot(...ls[i].pos.map((v, k) => v - ls[j].pos[k]) as Vec3);
        expect(dist).toBeGreaterThan(OFFSET.tick * 0.9);
      }
    }
  });
  it("on compact stages drops minor ticks and uses short titles", () => {
    expect(ticks([1, 1, 1], true).map((t) => t.text).sort()).toEqual(["x0", "x2", "y2", "z0"]);
    expect(titles([1, 1, 1], true).map((t) => t.text).sort()).toEqual(["X", "Y", "Z"]);
    expect(titles([1, 1, 1]).map((t) => t.text).sort()).toEqual(["Long x title", "Long y title", "Long z title"]);
  });
  it("keeps every label key unique (they are React keys)", () => {
    const keys = placeAxisLabels(spec, [1, 1, 1]).map((l) => l.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
