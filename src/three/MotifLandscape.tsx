import { useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import { useAnchors } from "./anchors";
import * as THREE from "three";
import type { Mode } from "../theme";
import { hex } from "../theme";
import { apy, int, pct } from "../format";

export type MotifProfile = { motif_id: number; rows: number; collapse_rate: number; median_yield: number; mean_yield: number };

/** The motif vocabulary as a landscape: each motif's 30-day APY shape is a ribbon, ordered front to back by
 *  how often a collapse followed it (training rows only). Colour runs by rank from muted (rarely) to red (often). */
export function MotifLandscape({ centroids, profile, mode, series = "apy", onSelect, selected }: {
  centroids: number[][]; profile: MotifProfile[]; mode: Mode; series?: "apy" | "tvl"; onSelect?: (id: number | null) => void; selected?: number | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const order = useMemo(() => [...profile].sort((a, b) => a.collapse_rate - b.collapse_rate), [profile]);
  const lo = new THREE.Color(hex(mode, "muted")), hi = new THREE.Color(hex(mode, "down"));
  const depth = 15, width = 11;
  const lines = useMemo(() => order.map((p, i) => {
    const v = centroids[p.motif_id].slice(series === "apy" ? 0 : 30, series === "apy" ? 30 : 60);
    const z = (i / Math.max(1, order.length - 1) - 0.5) * depth;
    const pts = v.map((y, d) => [(d / 29 - 0.5) * width, y * 0.9, z] as [number, number, number]);
    const t = i / Math.max(1, order.length - 1); // by rank: real collapse rates are bunched, so a ratio to the max would paint them all red
    return { p, pts, z, color: "#" + lo.clone().lerp(hi, t).getHexString() };
  }), [order, centroids, series, mode]); // eslint-disable-line
  const active = hover ?? selected ?? null;
  const act = lines.find((l) => l.p.motif_id === active);
  const grid = mode === "dark" ? "#1f4459" : "#d5d9df";
  const { overlay, projector } = useAnchors([
    { key: "lo", pos: [width / 2 + 2.6, -2.6, -depth / 2], node: <div className="axis-label">rarely followed by a collapse</div> },
    { key: "hi", pos: [width / 2 + 2.6, -2.6, depth / 2], node: <div className="axis-label" style={{ color: "var(--down)" }}>often followed by a collapse</div> },
    { key: "day", pos: [0, -3.2, depth / 2 + 1.6], node: <div className="axis-label">30 days before t → day −1</div> },
    ...(act ? [{ key: "tip", pos: act.pts[29], align: "right" as const, node: (
      <div className="tooltip" style={{ minWidth: 200 }}>
        <div className="tt-title">Motif #{act.p.motif_id}</div>
        <div className="tt-row"><span>Followed by a collapse</span><b>{pct(act.p.collapse_rate, 1)}</b></div>
        <div className="tt-row"><span>Median realised APY</span><b>{apy(act.p.median_yield)}</b></div>
        <div className="tt-row"><span>Pool-months</span><b>{int(act.p.rows)}</b></div>
      </div>) }] : []),
  ]);

  return (
    <>
    <Canvas camera={{ position: [19, 14, 23], fov: 38 }} dpr={[1, 2]}>
      <ambientLight intensity={0.8} />
      <gridHelper args={[24, 24, grid, grid]} position={[0, -2.6, 0]} />
      {lines.map(({ p, pts, color }) => {
        const on = active === p.motif_id;
        return (
          <Line key={p.motif_id} points={pts} color={on ? hex(mode, "B") : color} lineWidth={on ? 4 : 1.8}
            transparent opacity={active == null || on ? 1 : 0.35}
            onPointerOver={(e) => { e.stopPropagation(); setHover(p.motif_id); }} onPointerOut={() => setHover(null)}
            onClick={(e) => { e.stopPropagation(); onSelect?.(selected === p.motif_id ? null : p.motif_id); }} />
        );
      })}
      {projector}
      <OrbitControls target={[0, -1, 0]} enableDamping autoRotate={active == null} autoRotateSpeed={0.35} minDistance={9} maxDistance={40} enablePan={false} />
    </Canvas>
    {overlay}
    </>
  );
}
