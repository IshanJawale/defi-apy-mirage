/* Where the 3D axes' DOM labels go. Pure (no three.js, no React) so the placement rules can be unit-tested.
   The box is centred on the origin with half-extents `half`; `octant` is the sign of the camera position per axis. */

export type Vec3 = [number, number, number];
/** A tick in world units. `minor` ticks are dropped on compact (narrow) stages to keep labels apart. */
export type AxisTick = { at: number; label: string; minor?: boolean };
export type AxisSpec = { title: string; short?: string; ticks: AxisTick[] };
export type AxesSpec = { half: Vec3; x: AxisSpec; y: AxisSpec; z: AxisSpec };
export type LabelKind = "tick" | "title";
export type Align = "center" | "above" | "right" | "left" | "below";
export type PlacedLabel = { key: string; kind: LabelKind; text: string; pos: Vec3; align: Align };

const EPS = 1e-6;
export const OFFSET = { tick: 0.8, title: 3.1, titleCompact: 2.9, yTitleLift: 0.9 } as const;

/** Tick labels sit on the three front edges, titles beyond them. Two labels would otherwise land on the same corner:
 *  the z tick at the front corner (taken by the x axis' end label) and the y tick at floor level (next to the x axis'
 *  other end). Both are dropped; their gridlines still show the value. */
export function placeAxisLabels(spec: AxesSpec, octant: Vec3, compact = false, prefix = "ax"): PlacedLabel[] {
  const [hx, hy, hz] = spec.half;
  const [ox, oy, oz] = octant;
  const wx = -ox * hx, wy = -oy * hy; // back-wall x and floor y
  const keep = (t: AxisTick) => !(compact && t.minor);
  const title = compact ? OFFSET.titleCompact : OFFSET.title;
  const name = (a: AxisSpec) => (compact && a.short ? a.short : a.title);
  const out: PlacedLabel[] = [];
  for (const t of spec.x.ticks.filter(keep))
    out.push({ key: `${prefix}x${t.at}`, kind: "tick", text: t.label, pos: [t.at, wy, oz * (hz + OFFSET.tick)], align: "center" });
  for (const t of spec.z.ticks.filter(keep)) {
    if (Math.abs(t.at - oz * hz) < EPS) continue; // front corner: the x axis' end label is there
    out.push({ key: `${prefix}z${t.at}`, kind: "tick", text: t.label, pos: [ox * (hx + OFFSET.tick), wy, t.at], align: "center" });
  }
  for (const t of spec.y.ticks.filter(keep)) {
    if (Math.abs(t.at - wy) < EPS) continue; // floor level: next to the x axis' near end
    out.push({ key: `${prefix}y${t.at}`, kind: "tick", text: t.label, pos: [wx - ox * OFFSET.tick, t.at, oz * hz], align: ox > 0 ? "left" : "right" });
  }
  out.push({ key: `${prefix}xt`, kind: "title", text: name(spec.x), pos: [0, wy, oz * (hz + title)], align: "center" });
  out.push({ key: `${prefix}zt`, kind: "title", text: name(spec.z), pos: [ox * (hx + title), wy, 0], align: "center" });
  out.push({ key: `${prefix}yt`, kind: "title", text: name(spec.y), pos: [wx, hy + OFFSET.yTitleLift, oz * hz], align: "above" });
  return out;
}
