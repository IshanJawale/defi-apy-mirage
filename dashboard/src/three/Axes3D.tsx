import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Anchor } from "./anchors";
import { placeAxisLabels, type AxesSpec, type Vec3 } from "./axisLayout";
import s from "./stage.module.css";

/* Scientific-plot axes for a box centred on the origin with half-extents [hx, hy, hz]. Grid lines are drawn only on the
   three walls behind the data as seen from the camera's octant (the matplotlib convention), so they never sit between
   the viewer and the points. Ticks and titles are DOM labels on the three front edges. */

export type { AxesSpec } from "./axisLayout";

/** The walls (floor + two back walls) for the current octant, plus the three labelled edges with tick marks. */
export function AxesWalls({ spec, octant, grid, edge }: { spec: AxesSpec; octant: Vec3; grid: string; edge: string }) {
  const [hx, hy, hz] = spec.half;
  const [ox, oy, oz] = octant;
  const wx = -ox * hx, wy = -oy * hy, wz = -oz * hz; // back-wall coordinates
  const { gridGeo, edgeGeo } = useMemo(() => {
    const g: number[] = [], e: number[] = [];
    const seg = (arr: number[], a: Vec3, b: Vec3) => arr.push(...a, ...b);
    // floor (y = wy): lines of constant x and constant z
    for (const t of spec.x.ticks) seg(g, [t.at, wy, -hz], [t.at, wy, hz]);
    for (const t of spec.z.ticks) seg(g, [-hx, wy, t.at], [hx, wy, t.at]);
    // back wall x = wx (the y-z plane)
    for (const t of spec.y.ticks) seg(g, [wx, t.at, -hz], [wx, t.at, hz]);
    for (const t of spec.z.ticks) seg(g, [wx, -hy, t.at], [wx, hy, t.at]);
    // back wall z = wz (the x-y plane)
    for (const t of spec.y.ticks) seg(g, [-hx, t.at, wz], [hx, t.at, wz]);
    for (const t of spec.x.ticks) seg(g, [t.at, -hy, wz], [t.at, hy, wz]);
    // the outline of the three walls
    const rect = (pts: Vec3[]) => pts.forEach((p, i) => seg(e, p, pts[(i + 1) % pts.length]));
    rect([[-hx, wy, -hz], [hx, wy, -hz], [hx, wy, hz], [-hx, wy, hz]]);
    rect([[wx, -hy, -hz], [wx, hy, -hz], [wx, hy, hz], [wx, -hy, hz]]);
    rect([[-hx, -hy, wz], [hx, -hy, wz], [hx, hy, wz], [-hx, hy, wz]]);
    // tick marks on the front edges, pointing outward
    const tk = 0.28;
    for (const t of spec.x.ticks) seg(e, [t.at, wy, oz * hz], [t.at, wy, oz * (hz + tk)]);
    for (const t of spec.z.ticks) seg(e, [ox * hx, wy, t.at], [ox * (hx + tk), wy, t.at]);
    for (const t of spec.y.ticks) seg(e, [wx, t.at, oz * hz], [wx - ox * tk, t.at, oz * hz]);
    const mk = (arr: number[]) => { const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3)); return geo; };
    return { gridGeo: mk(g), edgeGeo: mk(e) };
  }, [spec, hx, hy, hz, ox, oz, wx, wy, wz]);
  useEffect(() => () => { gridGeo.dispose(); edgeGeo.dispose(); }, [gridGeo, edgeGeo]);
  return (
    <group>
      <lineSegments geometry={gridGeo}><lineBasicMaterial color={grid} /></lineSegments>
      <lineSegments geometry={edgeGeo}><lineBasicMaterial color={edge} /></lineSegments>
    </group>
  );
}

/** DOM anchors for tick labels and axis titles, placed by `placeAxisLabels` for the current octant. On compact
 *  (narrow) stages minor ticks are dropped and titles shortened so labels do not collide. */
export function axisAnchors(spec: AxesSpec, octant: Vec3, compact = false, prefix = "ax"): Anchor[] {
  return placeAxisLabels(spec, octant, compact, prefix).map((l) => ({
    key: l.key, pos: l.pos, align: l.align, node: <span className={l.kind === "tick" ? s.tick : s.title}>{l.text}</span>,
  }));
}
