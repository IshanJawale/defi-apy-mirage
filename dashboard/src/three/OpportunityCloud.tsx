import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { CloudRow, Pool } from "../data/types";
import { layerOf, type Layer } from "../data/selectors";
import { apy, pct, usd } from "../domain/format";
import { prefersReducedMotion } from "../charts/core";
import { useAnchors } from "./anchors";
import { AxesWalls, axisAnchors } from "./Axes3D";
import { CLOUD_AXES, cloudPosition, HX, HY, HZ } from "./cloudScale";
import { useStageColors, type StageColors } from "./colors";
import { Stage, stageCss as s, type Vec3, type View } from "./Stage";

export type CloudView = "picks" | "outcome";

/* Encoding (unchanged from the analysis): every eligible pool of one month, placed only by what was known before the
   decision date. x = headline APY at t on a log scale, clamped to 0.01%–1,000%; y = TVL at t on a log scale, clamped to
   $1M–$10B; z = the reward share of the APY, 0–1. */
const AXES = CLOUD_AXES;
const VIEWS: View[] = [
  { key: "3d", label: "3D", position: [19, 11.5, 21.5] },
  { key: "front", label: "APY × TVL", position: [0, 0, 34] },
  { key: "top", label: "APY × reward", position: [0, 34, 0.01] },
  { key: "side", label: "TVL × reward", position: [34, 0, 0] },
];

type Encode = { view: CloudView; layers: Record<Layer, boolean> };
function targetOf(rows: CloudRow[], { view, layers }: Encode, c: StageColors) {
  const n = rows.length, col = new Float32Array(n * 3), scale = new Float32Array(n), tmp = new THREE.Color();
  rows.forEach((r, i) => {
    const layer = layerOf(r);
    let hex = c.none, sz = 0.085;
    if (view === "picks") {
      if (layer === "both") { hex = c.both; sz = 0.21; } else if (layer === "onlyB") { hex = c.B; sz = 0.21; } else if (layer === "onlyA") { hex = c.A; sz = 0.21; }
    } else {
      hex = r.y_collapse ? c.bad : r.y_good ? c.good : c.none;
      sz = 0.06 + 0.16 * Math.min(1, Math.sqrt(Math.max(0, r.y_yield ?? 0) / 60)); // bigger paid more
      if (layer !== "none") sz = Math.max(sz, 0.16);
    }
    if (!layers[layer]) sz = 0;
    tmp.set(hex);
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    scale[i] = sz;
  });
  return { col, scale };
}

/** Instanced spheres. Colour and size ease toward their targets after any change, then the loop stops (no idle frames). */
function Points({ rows, enc, colors, onHover, onClickPoint }: {
  rows: CloudRow[]; enc: Encode; colors: StageColors; onHover: (i: number | null) => void; onClickPoint: (i: number, touch: boolean) => void;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const n = rows.length;
  const pos = useMemo(() => rows.map(cloudPosition), [rows]);
  const target = useMemo(() => targetOf(rows, enc, colors), [rows, enc, colors]);
  const cur = useRef({ col: target.col.slice(), scale: new Float32Array(n) });
  const settled = useRef(false);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), v: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color() }), []);

  useLayoutEffect(() => { // per-instance colours must exist before the first draw so the shader compiles with them
    const m = mesh.current;
    if (!m) return;
    for (let i = 0; i < n; i++) m.setColorAt(i, tmp.c.setRGB(target.col[i * 3], target.col[i * 3 + 1], target.col[i * 3 + 2]));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    (m.material as THREE.Material).needsUpdate = true;
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { settled.current = false; invalidate(); }, [target, invalidate]);

  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m || settled.current) return;
    const c = cur.current, k = prefersReducedMotion() ? 1 : 1 - Math.exp(-dt * 8);
    let diff = 0;
    for (let i = 0; i < n; i++) {
      const ds = target.scale[i] - c.scale[i];
      c.scale[i] += ds * k; diff = Math.max(diff, Math.abs(ds));
      for (let j = 0; j < 3; j++) { const dc = target.col[i * 3 + j] - c.col[i * 3 + j]; c.col[i * 3 + j] += dc * k; diff = Math.max(diff, Math.abs(dc)); }
      tmp.v.set(...pos[i]);
      tmp.s.setScalar(Math.max(1e-4, c.scale[i]));
      m.setMatrixAt(i, tmp.m.compose(tmp.v, tmp.q, tmp.s));
      m.setColorAt(i, tmp.c.setRGB(c.col[i * 3], c.col[i * 3 + 1], c.col[i * 3 + 2]));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    if (diff < 0.002) settled.current = true; else invalidate();
  });

  const visible = (i: number) => target.scale[i] > 0;
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, n]}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); const i = e.instanceId; onHover(i != null && visible(i) ? i : null); }}
      onPointerOut={() => onHover(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta > 6 || e.instanceId == null || !visible(e.instanceId)) return; // a drag, not a click
        onClickPoint(e.instanceId, (e.nativeEvent as PointerEvent).pointerType === "touch");
      }}>
      <sphereGeometry args={[1, 18, 14]} />
      <meshStandardMaterial roughness={0.55} metalness={0} />
    </instancedMesh>
  );
}

/** Dashed drop lines from the active point to the floor and the two back walls, so its values read off the axes. */
function Guides({ p, octant, color }: { p: Vec3; octant: Vec3; color: string }) {
  const [ox, oy, oz] = octant;
  const fy = -oy * HY, wx = -ox * HX, wz = -oz * HZ;
  const segs: [Vec3, Vec3][] = [[p, [p[0], fy, p[2]]], [p, [wx, p[1], p[2]]], [p, [p[0], p[1], wz]]];
  return <group>{segs.map((sg, i) => <Line key={i} points={sg} color={color} lineWidth={1} dashed dashSize={0.22} gapSize={0.16} transparent opacity={0.8} />)}</group>;
}

export function OpportunityCloud({ rows, pools, view, layers, selected, onHover, onSelect, onOpen, monthKey }: {
  rows: CloudRow[]; pools: Pool[]; view: CloudView; layers: Record<Layer, boolean>; selected: number | null; monthKey: string;
  onHover?: (i: number | null) => void; onSelect: (i: number | null) => void; onOpen: (poolId: string) => void;
}) {
  const colors = useStageColors();
  const [octant, setOctant] = useState<Vec3>([1, 1, 1]);
  const [hover, setHover] = useState<number | null>(null);
  const [compact, setCompact] = useState(false);
  const enc = useMemo(() => ({ view, layers }), [view, layers]);
  const active = hover ?? selected;
  const r = active != null ? rows[active] : null;
  const pool = r ? pools[r.p] : null;
  const p = r ? cloudPosition(r) : null;
  const hv = (i: number | null) => { setHover(i); onHover?.(i); };

  const tip = r && pool && p ? (
    <div className={s.tip}>
      <div className={s.tipTitle}>{pool.symbol ?? "?"}</div>
      <div className={s.tipSub}>{pool.project} · {pool.chain}</div>
      <div className={s.tipRow}><span>Headline APY at t</span><b>{apy(r.apy_now)}</b></div>
      <div className={s.tipRow}><span>TVL at t</span><b>{usd(r.tvl_now)}</b></div>
      <div className={s.tipRow}><span>Reward share</span><b>{pct(r.reward_share)}</b></div>
      {view === "outcome" && <div className={s.tipRow}><span>Paid, next 30 days</span><b>{apy(r.y_yield)}{r.y_collapse ? " · collapsed" : ""}</b></div>}
    </div>
  ) : null;
  const { overlay, projector } = useAnchors([...axisAnchors(AXES, octant, compact), ...(tip && p ? [{ key: "tip", pos: p, node: tip, align: "above" as const }] : [])]);

  return (
    <Stage views={VIEWS} radius={9.6} colors={colors} minDistance={7} maxDistance={48} onOctant={setOctant} overlay={overlay} onCompact={setCompact}
      label="Every eligible pool of the month in three dimensions" hint="Drag to rotate · scroll or pinch to zoom · right-drag to pan · click a pool to open it"
      onMiss={() => onSelect(null)}>
      <AxesWalls spec={AXES} octant={octant} grid={colors.grid} edge={colors.edge} />
      <Points key={monthKey} rows={rows} enc={enc} colors={colors} onHover={hv}
        onClickPoint={(i, touch) => { if (touch) onSelect(i); else { const id = pools[rows[i].p]?.pool_id; if (id) onOpen(id); } }} />
      {p && <Guides p={p} octant={octant} color={colors.ink2} />}
      {projector}
    </Stage>
  );
}
