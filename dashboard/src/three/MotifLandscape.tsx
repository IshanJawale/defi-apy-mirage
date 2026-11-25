import { useMemo, useState } from "react";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { MotifProfile } from "../data/types";
import { apy, int, pct } from "../domain/format";
import { useAnchors } from "./anchors";
import { AxesWalls, axisAnchors, type AxesSpec } from "./Axes3D";
import { useStageColors } from "./colors";
import { Stage, stageCss as s, type Vec3, type View } from "./Stage";

/* The motif vocabulary as a landscape: each motif's 30-day shape (APY, or daily TVL change) is a ribbon, ordered front
   to back by how often a collapse followed it on training rows only. Colour runs by that rank, sage to pink. */
const HX = 5.5, HZ = 7.5, YS = 0.9;
const VIEWS: View[] = [
  { key: "3d", label: "3D", position: [21, 14, 25.5] },
  { key: "front", label: "Shapes", position: [0, 1, 30] },
  { key: "side", label: "By collapse rank", position: [30, 1, 0] },
  { key: "top", label: "Top", position: [0, 30, 0.01] },
];

export function MotifLandscape({ centroids, profile, series, selected, onSelect }: {
  centroids: number[][]; profile: MotifProfile[]; series: "apy" | "tvl"; selected: number | null; onSelect: (id: number | null) => void;
}) {
  const colors = useStageColors();
  const [octant, setOctant] = useState<Vec3>([1, 1, 1]);
  const [hover, setHover] = useState<number | null>(null);
  const [compact, setCompact] = useState(false);
  const order = useMemo(() => [...profile].sort((a, b) => a.collapse_rate - b.collapse_rate), [profile]);
  const n = order.length;
  const zOf = (rank: number) => (rank / Math.max(1, n - 1) - 0.5) * 2 * HZ;
  const lines = useMemo(() => {
    const lo = new THREE.Color(colors.rampLo), hi = new THREE.Color(colors.rampHi);
    return order.map((p, i) => {
      const v = centroids[p.motif_id].slice(series === "apy" ? 0 : 30, series === "apy" ? 30 : 60);
      const pts = v.map((y, d) => [(d / 29 - 0.5) * 2 * HX, y * YS, zOf(i)] as Vec3);
      // by rank: real collapse rates are bunched, so a ratio to the maximum would paint nearly all of them one colour
      return { p, pts, color: "#" + lo.clone().lerp(hi, i / Math.max(1, n - 1)).getHexString() };
    });
  }, [order, centroids, series, colors]); // eslint-disable-line react-hooks/exhaustive-deps
  const hy = Math.max(2, ...lines.flatMap((l) => l.pts.map((q) => Math.abs(q[1])))) + 0.2;

  const axes: AxesSpec = useMemo(() => {
    const yt = [-3, -2, -1, 0, 1, 2, 3].filter((v) => Math.abs(v * YS) <= hy);
    const mid = Math.floor((n - 1) / 2);
    return {
      half: [HX, hy, HZ],
      x: { title: "Days before the decision date", short: "Days before t", ticks: [0, 10, 20, 29].map((d) => ({ at: (d / 29 - 0.5) * 2 * HX, label: `${d - 30}`, minor: d === 10 || d === 20 })) },
      y: { title: series === "apy" ? "APY, standardised" : "Daily TVL change, standardised", short: series === "apy" ? "APY (σ)" : "TVL change (σ)",
        ticks: yt.map((v) => ({ at: v * YS, label: `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}σ`, minor: v % 2 !== 0 })) },
      z: { title: "Share followed by a collapse", short: "Collapse share", ticks: n ? [0, mid, n - 1].map((i) => ({ at: zOf(i), label: pct(order[i].collapse_rate, 1), minor: i === mid })) : [] },
    };
  }, [hy, n, order, series]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = hover ?? selected;
  const act = lines.find((l) => l.p.motif_id === active);
  const tip = act ? (
    <div className={s.tip}>
      <div className={s.tipTitle}>Motif #{act.p.motif_id}</div>
      <div className={s.tipRow}><span>Followed by a collapse</span><b>{pct(act.p.collapse_rate, 1)}</b></div>
      <div className={s.tipRow}><span>Median realised APY</span><b>{apy(act.p.median_yield)}</b></div>
      <div className={s.tipRow}><span>Pool-months</span><b>{int(act.p.rows)}</b></div>
    </div>
  ) : null;
  const { overlay, projector } = useAnchors([...axisAnchors(axes, octant, compact), ...(tip && act ? [{ key: "tip", pos: act.pts[29], node: tip, align: "right" as const }] : [])]);

  return (
    <Stage views={VIEWS} radius={10.5} colors={colors} minDistance={9} maxDistance={52} onOctant={setOctant} overlay={overlay} onCompact={setCompact}
      label="All motif shapes as ribbons, ordered by how often a collapse followed" hint="Drag to rotate · scroll to zoom · click a ribbon to select it"
      onMiss={() => onSelect(null)}
      corner={<RampLegend lo={colors.rampLo} hi={colors.rampHi} min={order[0]?.collapse_rate} max={order[n - 1]?.collapse_rate} />}>
      <AxesWalls spec={axes} octant={octant} grid={colors.grid} edge={colors.edge} />
      {lines.map(({ p, pts, color }) => {
        const on = active === p.motif_id;
        return (
          <Line key={p.motif_id} points={pts} color={on ? colors.select : color} lineWidth={on ? 4 : 1.8} transparent opacity={active == null || on ? 1 : 0.3}
            onPointerOver={(e) => { e.stopPropagation(); setHover(p.motif_id); }} onPointerOut={() => setHover(null)}
            onClick={(e) => { e.stopPropagation(); if (e.delta > 6) return; onSelect(selected === p.motif_id ? null : p.motif_id); }} />
        );
      })}
      {projector}
    </Stage>
  );
}

function RampLegend({ lo, hi, min, max }: { lo: string; hi: string; min?: number; max?: number }) {
  return (
    <div className={s.legend}>
      <div className={s.legendTitle}>Share of pool-months followed by a collapse</div>
      <div className={s.ramp} style={{ background: `linear-gradient(90deg, ${lo}, ${hi})` }} />
      <div className={s.rampEnds}><span>{pct(min, 1)}</span><span>{pct(max, 1)}</span></div>
    </div>
  );
}
