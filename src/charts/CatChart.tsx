import { useState } from "react";
import { scaleLinear, scalePoint } from "d3-scale";
import { line } from "d3-shape";
import { max, min } from "d3-array";
import { useWidth } from "../components/ui";

export type CatSeries = { key: string; label: string; color: string; values: (number | null)[] };

/** Lines over a small categorical x-axis (K, or the λ grid), with points, a highlighted category and a tooltip. */
export function CatChart({ xs, series, height = 240, yFormat, xLabel, highlight, zeroBased = false }: {
  xs: (string | number)[]; series: CatSeries[]; height?: number; yFormat: (v: number) => string; xLabel?: string;
  highlight?: string | number; zeroBased?: boolean;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const m = { t: 14, r: 16, b: xLabel ? 40 : 26, l: 48 };
  const iw = Math.max(10, w - m.l - m.r), ih = height - m.t - m.b;
  const x = scalePoint<string>().domain(xs.map(String)).range([0, iw]).padding(0.4);
  const vals = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const lo = zeroBased ? Math.min(0, min(vals) ?? 0) : min(vals) ?? 0, hi = max(vals) ?? 1;
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.05 || 1;
  const y = scaleLinear().domain([zeroBased ? lo : lo - pad, hi + pad]).nice().range([ih, 0]);
  // if the formatter would print two ticks the same (a very narrow range), show more decimals
  const ticks = y.ticks(5);
  const labels = ticks.map(yFormat);
  const dup = new Set(labels).size < labels.length;
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  const fmtTick = (v: number) => {
    if (!dup) return yFormat(v);
    const pctAxis = yFormat(0.5).includes('%') && Math.abs(hi) <= 1.5;
    const dec = Math.max(0, Math.ceil(-Math.log10((pctAxis ? step * 100 : step))) );
    return pctAxis ? (v * 100).toFixed(dec) + '%' : v.toFixed(dec) + (yFormat(1).includes('%') ? '%' : '');
  };
  const mk = line<[string, number | null]>().defined((p) => p[1] != null).x((p) => x(p[0])!).y((p) => y(p[1] as number));
  return (
    <div className="chart" ref={ref} style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height}>
          <g transform={`translate(${m.l},${m.t})`}>
            {ticks.map((t) => (
              <g key={t} className="tick" transform={`translate(0,${y(t)})`}><line x2={iw} /><text x={-10} dy="0.32em" textAnchor="end">{fmtTick(t)}</text></g>
            ))}
            {highlight != null && x(String(highlight)) != null && (
              <g>
                <rect x={x(String(highlight))! - 18} width={36} height={ih} rx={8} fill="var(--hair-soft)" />
              </g>
            )}
            {xs.map((c) => (
              <text key={String(c)} x={x(String(c))} y={ih + 18} textAnchor="middle"
                style={String(c) === String(highlight) ? { fill: "var(--ink)", fontWeight: 700 } : undefined}>{String(c)}</text>
            ))}
            {xLabel && <text x={iw / 2} y={ih + 34} textAnchor="middle">{xLabel}</text>}
            {series.map((s) => (
              <g key={s.key}>
                <path d={mk(xs.map((c, i) => [String(c), s.values[i]])) ?? ""} fill="none" stroke={s.color} strokeWidth={2.2} />
                {s.values.map((v, i) => v != null && (
                  <circle key={i} cx={x(String(xs[i]))} cy={y(v)} r={hover === i ? 6 : 4.5} fill={s.color} stroke="var(--paper)" strokeWidth={2} />
                ))}
              </g>
            ))}
            {xs.map((c, i) => (
              <rect key={`h${i}`} x={x(String(c))! - x.step() / 2} width={x.step()} height={ih} fill="transparent"
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
            ))}
          </g>
        </svg>
      )}
      {hover != null && (
        <div className="tooltip" style={{ left: m.l + x(String(xs[hover]))!, top: m.t + 4 }}>
          <div className="tt-title">{xLabel ? `${xLabel.split(",")[0]} = ` : ""}{String(xs[hover])}</div>
          {series.map((s) => s.values[hover] != null && (
            <div className="tt-row" key={s.key}><span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              <span className="dot" style={{ background: s.color }} />{s.label}</span><b>{yFormat(s.values[hover] as number)}</b></div>
          ))}
        </div>
      )}
    </div>
  );
}
