import { useEffect, useState } from "react";
import { scaleLinear } from "d3-scale";
import { useWidth } from "../components/ui";

export type DropRow = { key: string; label: string; name: string; color: string; adv: number; paid: number; strong?: boolean };

/** "The drop": each list's advertised APY on the decision date against what it paid over the next 30 days.
 *  The one orchestrated motion on the site: the right ends fall from the promise to the payout on load. */
export function Drop({ rows, height = 380, caption }: { rows: DropRow[]; height?: number; caption?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [t, setT] = useState(0);
  const sig = rows.map((r) => `${r.key}:${r.adv}:${r.paid}`).join("|");
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setT(1); return; }
    setT(0);
    let raf = 0;
    const start = performance.now() + 350, dur = 1500;
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / dur));
      setT(1 - Math.pow(1 - k, 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [sig]);

  const m = { t: 44, b: 18 };
  const xl = 118, xr = Math.max(xl + 120, w - 190);
  const top = Math.max(...rows.flatMap((r) => [r.adv, r.paid]), 1) * 1.06;
  const y = scaleLinear().domain([0, top]).nice(4).range([height - m.b, m.t]);
  const cur = rows.map((r) => ({ r, yl: y(r.adv), yr: y(r.adv + (r.paid - r.adv) * t) }));
  const dodge = (side: "yl" | "yr", gap: number) => {
    const order = [...cur].sort((a, b) => a[side] - b[side]);
    const pos = new Map<string, number>();
    let last = -Infinity;
    for (const c of order) { const p = Math.max(c[side], last + gap); pos.set(c.r.key, p); last = p; }
    return pos;
  };
  const L = dodge("yl", 22), R = dodge("yr", 48);

  return (
    <div ref={ref} className="chart" style={{ height }} role="img"
      aria-label={rows.map((r) => `${r.name}: advertised ${r.adv.toFixed(1)}%, paid ${r.paid.toFixed(1)}%`).join("; ")}>
      {w > 0 && (
        <svg width={w} height={height}>
          {y.ticks(4).map((v) => (
            <g key={v}>
              <line x1={xl} x2={xr} y1={y(v)} y2={y(v)} stroke="var(--deep-line)" strokeWidth={1} />
              <text x={xl + (xr - xl) / 2} y={y(v) - 5} textAnchor="middle" style={{ fill: "var(--deep-line)", fontSize: 11 }}>{v}%</text>
            </g>
          ))}
          <line x1={xl} x2={xl} y1={m.t - 10} y2={height - m.b} stroke="var(--deep-muted)" strokeWidth={1.2} />
          <line x1={xr} x2={xr} y1={m.t - 10} y2={height - m.b} stroke="var(--deep-muted)" strokeWidth={1.2} />
          <text x={xl} y={18} textAnchor="middle" style={{ fill: "var(--deep-ink)", fontSize: 13, fontWeight: 600 }}>Advertised on the day</text>
          <text x={xr} y={18} textAnchor="middle" style={{ fill: "var(--deep-ink)", fontSize: 13, fontWeight: 600 }}>Paid over the next 30 days</text>
          {cur.map(({ r, yl, yr }) => (
            <g key={r.key} opacity={r.strong === false ? 0.85 : 1}>
              <line x1={xl} y1={yl} x2={xr} y2={yr} stroke={r.color} strokeWidth={r.strong ? 3.5 : 2.5} strokeLinecap="round" />
              <circle cx={xl} cy={yl} r={5.5} fill="var(--deep)" stroke={r.color} strokeWidth={2.5} />
              <circle cx={xr} cy={yr} r={6} fill={r.color} />
              <text x={xl - 14} y={L.get(r.key)!} dy="0.34em" textAnchor="end" style={{ fill: "var(--deep-ink)", fontSize: 14, fontWeight: 600 }}>
                {r.label} <tspan style={{ fontWeight: 500, fill: "var(--deep-muted)" }}>{r.adv.toFixed(0)}%</tspan>
              </text>
              <text x={xr + 16} y={R.get(r.key)!} dy="-0.1em" style={{ fill: "var(--deep-ink)", fontSize: 22, fontWeight: 650, fontFamily: "var(--display)", fontStretch: "112%" }}>
                {(r.adv + (r.paid - r.adv) * t).toFixed(1)}%
              </text>
              <text x={xr + 16} y={R.get(r.key)! + 17} style={{ fill: r.color, fontSize: 12.5, fontWeight: 600 }}>{r.label}  {r.name}</text>
            </g>
          ))}
          {caption && <text x={xl} y={height - 2} style={{ fill: "var(--deep-muted)", fontSize: 11.5 }}>{caption}</text>}
        </svg>
      )}
    </div>
  );
}
