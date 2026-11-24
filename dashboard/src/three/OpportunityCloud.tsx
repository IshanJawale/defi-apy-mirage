import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import { useAnchors, type Anchor } from "./anchors";
import * as THREE from "three";
import type { CloudRow, Pool } from "../data";
import { hex, type Mode } from "../theme";
import { apy, pct, usd } from "../format";

export type CloudMode = "picks" | "outcome";
type Props = { rows: CloudRow[]; pools: Pool[]; mode: Mode; view: CloudMode; showA: boolean; showB: boolean; onPick?: (poolId: string) => void };

const SPAN = 6; // half-width of the cube
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Every eligible pool of one month in 3D, placed only by what was known before the decision date:
 *  x = headline APY (log), y = TVL (log), z = reward share of the APY. */
function Points({ rows, pools, mode, view, showA, showB, onPick, setHover }: Props & { setHover: (i: number | null) => void }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const n = rows.length;
  const pos = useMemo(() => {
    const out = new Float32Array(n * 3);
    rows.forEach((r, i) => {
      const lx = Math.log10(Math.max(r.apy_now, 0.01)); // 0.01% .. 1000%
      const ly = Math.log10(Math.max(r.tvl_now, 1e6)); // $1M .. $10B
      out[i * 3] = clamp(((lx + 2) / 5) * 2 - 1, -1, 1) * SPAN;
      out[i * 3 + 1] = clamp(((ly - 6) / 4) * 2 - 1, -1, 1) * SPAN * 0.7;
      out[i * 3 + 2] = (clamp(r.reward_share ?? 0, 0, 1) * 2 - 1) * SPAN;
    });
    return out;
  }, [rows, n]);

  const target = useMemo(() => {
    const col = new Float32Array(n * 3), scale = new Float32Array(n);
    const c = new THREE.Color();
    rows.forEach((r, i) => {
      const inA = showA && r.rank_A != null, inB = showB && r.rank_B != null;
      let key: Parameters<typeof hex>[1] = "muted", s = 0.085;
      if (view === "picks") {
        if (inA && inB) { key = "ink"; s = 0.2; } else if (inB) { key = "B"; s = 0.2; } else if (inA) { key = "A"; s = 0.2; }
      } else {
        if (r.y_collapse) key = "down"; else if (r.y_good) key = "up";
        s = 0.06 + 0.16 * Math.min(1, Math.sqrt(Math.max(0, r.y_yield ?? 0) / 60));
        if (inA || inB) s = Math.max(s, 0.16);
      }
      c.set(hex(mode, key));
      col.set([c.r, c.g, c.b], i * 3);
      scale[i] = s;
    });
    return { col, scale };
  }, [rows, n, view, showA, showB, mode]);

  const cur = useRef<{ col: Float32Array; scale: Float32Array } | null>(null);
  useEffect(() => {
    cur.current = { col: target.col.slice(), scale: new Float32Array(n).fill(0.001) };
    const m = mesh.current;
    if (m) { // create per-instance colours before the first render so the shader is compiled with them
      const c0 = new THREE.Color();
      for (let i = 0; i < n; i++) m.setColorAt(i, c0.setRGB(target.col[i * 3], target.col[i * 3 + 1], target.col[i * 3 + 2]));
      (m.material as THREE.Material).needsUpdate = true;
    }
  }, [n]); // eslint-disable-line
  const m4 = useMemo(() => new THREE.Matrix4(), []), q = useMemo(() => new THREE.Quaternion(), []);
  const v = useMemo(() => new THREE.Vector3(), []), sv = useMemo(() => new THREE.Vector3(), []), col = useMemo(() => new THREE.Color(), []);

  useFrame((_, dt) => {
    const m = mesh.current, c = cur.current;
    if (!m || !c) return;
    const k = 1 - Math.exp(-dt * 7);
    for (let i = 0; i < n; i++) {
      c.scale[i] += (target.scale[i] - c.scale[i]) * k;
      for (let j = 0; j < 3; j++) c.col[i * 3 + j] += (target.col[i * 3 + j] - c.col[i * 3 + j]) * k;
      v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      sv.setScalar(c.scale[i]);
      m4.compose(v, q, sv);
      m.setMatrixAt(i, m4);
      col.setRGB(c.col[i * 3], c.col[i * 3 + 1], c.col[i * 3 + 2]);
      m.setColorAt(i, col);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, n]} key={n}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHover(e.instanceId ?? null); }}
      onPointerOut={() => setHover(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (e.instanceId != null && onPick) onPick(pools[rows[e.instanceId].p]?.pool_id); }}>
      <sphereGeometry args={[1, 14, 14]} />
      <meshStandardMaterial roughness={0.35} metalness={0.15} />
    </instancedMesh>
  );
}

function Axes({ mode }: { mode: Mode }) {
  const c = mode === "dark" ? "#1f4459" : "#d5d9df";
  const S = SPAN, H = SPAN * 0.7;
  const box: [number, number, number][][] = [
    [[-S, -H, -S], [S, -H, -S], [S, -H, S], [-S, -H, S], [-S, -H, -S]],
    [[-S, -H, -S], [-S, H, -S]], [[S, -H, -S], [S, H, -S]], [[-S, -H, S], [-S, H, S]],
  ];
  return (
    <group>
      <gridHelper args={[S * 2, 12, c, c]} position={[0, -H, 0]} />
      {box.map((pts, i) => <Line key={i} points={pts} color={c} lineWidth={1} />)}
    </group>
  );
}

function axisAnchors(): Anchor[] {
  const S = SPAN, H = SPAN * 0.7;
  const lab = (key: string, text: string, pos: [number, number, number], strong = false): Anchor => ({
    key, pos, node: <div className="axis-label" style={strong ? { color: "var(--ink-2)", fontSize: 11.5 } : undefined}>{text}</div>,
  });
  return [
    ...[0.1, 1, 10, 100].map((t) => lab(`x${t}`, `${t}%`, [(((Math.log10(t) + 2) / 5) * 2 - 1) * S, -H - 0.5, S + 0.7])),
    ...[1e6, 1e7, 1e8, 1e9, 1e10].map((t) => lab(`y${t}`, usd(t), [-S - 0.8, (((Math.log10(t) - 6) / 4) * 2 - 1) * H, S])),
    ...[0, 0.5, 1].map((t) => lab(`z${t}`, pct(t), [S + 1.3, -H - 0.2, (t * 2 - 1) * S * 0.92])),
    lab("xt", "Headline APY at t →", [0, -H - 1.3, S + 1.6], true),
    lab("yt", "TVL at t", [-S - 0.8, H + 0.7, S], true),
    lab("zt", "Reward share of APY →", [S + 1.5, -H - 1.1, 0], true),
  ];
}

export function OpportunityCloud(props: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const [rotate, setRotate] = useState(true);
  const r = hover != null ? props.rows[hover] : null;
  const pool = r ? props.pools[r.p] : null;
  const hp = useMemo(() => {
    if (hover == null) return null;
    const row = props.rows[hover];
    const lx = Math.log10(Math.max(row.apy_now, 0.01)), ly = Math.log10(Math.max(row.tvl_now, 1e6));
    return [clamp(((lx + 2) / 5) * 2 - 1, -1, 1) * SPAN, clamp(((ly - 6) / 4) * 2 - 1, -1, 1) * SPAN * 0.7,
      (clamp(row.reward_share ?? 0, 0, 1) * 2 - 1) * SPAN] as [number, number, number];
  }, [hover, props.rows]);
  const tip = r && pool && hp ? (
    <div className="tooltip" style={{ minWidth: 210 }}>
      <div className="tt-title">{pool.symbol ?? "?"} <span style={{ color: "var(--deep-muted)", fontWeight: 500 }}>{pool.project}, {pool.chain}</span></div>
      <div className="tt-row"><span>Headline APY at t</span><b>{apy(r.apy_now)}</b></div>
      <div className="tt-row"><span>TVL at t</span><b>{usd(r.tvl_now)}</b></div>
      <div className="tt-row"><span>Reward share</span><b>{pct(r.reward_share)}</b></div>
      {r.yhat != null && <div className="tt-row"><span>Model: predicted APY</span><b>{apy(r.yhat)}</b></div>}
      {r.phat != null && <div className="tt-row"><span>Model: P(collapse)</span><b>{pct(r.phat, 1)}</b></div>}
      {props.view === "outcome" && <>
        <div className="tt-row" style={{ marginTop: 4 }}><span>Realised APY, next 30 days</span><b>{apy(r.y_yield)}</b></div>
        <div className="tt-row"><span>Collapsed</span><b style={{ color: r.y_collapse ? "var(--down)" : "var(--up)" }}>{r.y_collapse ? "yes" : "no"}</b></div>
      </>}
      {(r.rank_A != null || r.rank_B != null) && (
        <div className="tt-row" style={{ marginTop: 4 }}>
          <span>Picked</span><b>{[r.rank_A != null && `A #${r.rank_A}`, r.rank_B != null && `B #${r.rank_B}`].filter(Boolean).join(", ")}</b>
        </div>
      )}
    </div>
  ) : null;
  const { overlay, projector } = useAnchors([
    ...axisAnchors(),
    ...(tip && hp ? [{ key: "tip", pos: hp, node: tip, align: "above" as const }] : []),
  ]);
  return (
    <>
    <Canvas camera={{ position: [15, 8.5, 17], fov: 40 }} dpr={[1, 2]} onPointerDown={() => setRotate(false)}
      style={{ cursor: hover != null ? "pointer" : "grab" }}>
      <ambientLight intensity={props.mode === "dark" ? 0.55 : 0.9} />
      <directionalLight position={[10, 14, 8]} intensity={1.4} />
      <directionalLight position={[-8, -4, -10]} intensity={0.35} color="#7fa8ff" />
      <Axes mode={props.mode} />
      <Points {...props} setHover={setHover} />
      {projector}
      <OrbitControls target={[0, -2, 0]} enableDamping dampingFactor={0.08} autoRotate={rotate} autoRotateSpeed={0.55} minDistance={8} maxDistance={34}
        enablePan={false} />
    </Canvas>
    {overlay}
    </>
  );
}
