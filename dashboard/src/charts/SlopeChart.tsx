import { useEffect, useState } from "react";
import { scaleLinear } from "d3-scale";
import { css, dodge, Frame, prefersReducedMotion } from "./core";

export type SlopeRow = { key: string; label: string; name: string; color: string; dash?: string; from: number; to: number; strong?: boolean };

/** Two columns, "advertised" and "paid", joined by one line per list. The right ends fall from the promise to the payout
 *  once on load (the site's one orchestrated motion; skipped under reduced motion). */
export function SlopeChart({ rows, height = 380, fromTitle, toTitle, format, label }: {
  rows: SlopeRow[]; height?: number; fromTitle: string; toTitle: string; format: (v: number) => string; label: string;
}) {
  const [t, setT] = useState(() => (prefersReducedMotion() ? 1 : 0));
  const sig = rows.map((r) => `${r.key}:${r.from}:${r.to}`).join("|");
  useEffect(() => {
    if (prefersReducedMotion()) { setT(1); return; }
    setT(0);
    let raf = 0;
    const start = performance.now() + 300, dur = 1400;
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / dur));
      setT(1 - Math.pow(1 - k, 3));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [sig]);

  const top = 40, bottom = 16;
  const y = scaleLinear().domain([0, Math.max(...rows.flatMap((r) => [r.from, r.to]), 1)]).nice(4).range([height - bottom, top]);
  const cur = rows.map((r) => ({ r, yl: y(r.from), yr: y(r.from + (r.to - r.from) * t) }));
  const L = dodge(cur.map((c) => c.yl), 20, top, height - bottom);
  const R = dodge(cur.map((c) => c.yr), 38, top, height - bottom);

  return (
    <Frame height={height} label={`${label}: ${rows.map((r) => `${r.name} ${format(r.from)} to ${format(r.to)}`).join("; ")}`}>
      {(w) => {
        const narrow = w < 480;
        const xl = narrow ? 64 : 110, xr = Math.max(xl + 100, w - (narrow ? 96 : 170));
        return {
          svg: (
            <g>
              {y.ticks(4).map((v) => (
                <g key={v}>
                  <line x1={xl} x2={xr} y1={y(v)} y2={y(v)} className={v === 0 ? css.base : css.grid} />
                  <text x={xl + 8} y={y(v) - 5} className={`${css.tick} ${css.haloText}`}>{format(v)}</text>
                </g>
              ))}
              <line x1={xl} x2={xl} y1={top - 8} y2={height - bottom} className={css.domain} />
              <line x1={xr} x2={xr} y1={top - 8} y2={height - bottom} className={css.domain} />
              <text x={xl} y={14} textAnchor="middle" className={css.axisTitle}>{fromTitle}</text>
              <text x={xr} y={14} textAnchor="middle" className={css.axisTitle}>{toTitle}</text>
              {cur.map(({ r, yl, yr }, i) => (
                <g key={r.key}>
                  <line x1={xl} y1={yl} x2={xr} y2={yr} stroke={r.color} strokeWidth={r.strong ? 3 : 2} strokeDasharray={r.dash} strokeLinecap="round" />
                  <circle cx={xl} cy={yl} r={5} fill="var(--window)" stroke={r.color} strokeWidth={2.5} />
                  <circle cx={xr} cy={yr} r={6} fill={r.color} className={css.halo} />
                  <text x={xl - 12} y={L[i]} dy="0.34em" textAnchor="end" className={css.endLabel}>
                    {r.label}<tspan className={css.endValue} dx={5}>{format(r.from)}</tspan>
                  </text>
                  <text x={xr + 14} y={R[i]} dy="-0.05em" className={css.endLabel} fontSize={narrow ? 15 : 20} letterSpacing="-0.02em">{format(r.from + (r.to - r.from) * t)}</text>
                  <text x={xr + 14} y={R[i] + 16} className={css.muted}>{r.label}{narrow ? "" : ` · ${r.name}`}</text>
                </g>
              ))}
            </g>
          ),
        };
      }}
    </Frame>
  );
}
