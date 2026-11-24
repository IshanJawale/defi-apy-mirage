import { useMemo, useState } from "react";
import { scaleLinear, scaleUtc } from "d3-scale";
import { line } from "d3-shape";
import { bisector, extent, max, min } from "d3-array";
import { useWidth } from "../components/ui";

export type ScrubSeries = { key: string; label: string; color: string; width?: number; points: { x: Date; y: number | null }[] };

/** A brokerage-style chart: move across it and `onScrub` reports the month under the pointer, so the page's headline
 *  figure can follow it. Thin gridlines on the left, direct labels at the line ends, no legend box. */
export function Scrub({ series, height = 380, yFormat, vFormat, xFormat, onScrub, tooltip = false, zero = true, focus }: {
  series: ScrubSeries[]; height?: number; yFormat: (v: number) => string; vFormat?: (v: number) => string; xFormat: (d: Date) => string;
  onScrub?: (i: number | null, d: Date | null) => void; tooltip?: boolean; zero?: boolean; focus?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hi, setHi] = useState<number | null>(null);
  const fv = vFormat ?? yFormat;
  const m = { t: 16, r: 128, b: 30, l: 44 };
  const iw = Math.max(10, w - m.l - m.r), ih = height - m.t - m.b;
  const xs = useMemo(() => {
    const all = new Map<number, Date>();
    series.forEach((s) => s.points.forEach((p) => all.set(+p.x, p.x)));
    return [...all.values()].sort((a, b) => +a - +b);
  }, [series]);
  const vals = series.flatMap((s) => s.points.map((p) => p.y).filter((v): v is number => v != null));
  const x = scaleUtc().domain(extent(xs) as [Date, Date]).range([0, iw]);
  const y = scaleLinear().domain([zero ? Math.min(0, min(vals) ?? 0) : (min(vals) ?? 0), (max(vals) ?? 1) * 1.06]).nice(4).range([ih, 0]);
  const mk = line<{ x: Date; y: number | null }>().defined((p) => p.y != null).x((p) => x(p.x)).y((p) => y(p.y as number));

  // end labels: value and name, nudged apart
  const ends = series.map((s) => {
    const last = [...s.points].reverse().find((p) => p.y != null);
    return last ? { s, v: last.y as number, py: y(last.y as number) } : null;
  }).filter(Boolean).sort((a, b) => a!.py - b!.py) as { s: ScrubSeries; v: number; py: number }[];
  for (let i = 1; i < ends.length; i++) ends[i].py = Math.max(ends[i].py, ends[i - 1].py + 18);

  const bis = bisector((d: Date) => +d).center;
  const move = (e: React.PointerEvent<SVGRectElement>) => {
    const i = bis(xs, +x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left));
    setHi(i); onScrub?.(i, xs[i]);
  };
  const leave = () => { setHi(null); onScrub?.(null, null); };
  const hx = hi != null ? xs[hi] : null;
  const ordered = [...series].sort((a, b) => (a.key === focus ? 1 : b.key === focus ? -1 : 0)); // focus line drawn last

  return (
    <div className="chart" ref={ref} style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height}>
          <g transform={`translate(${m.l},${m.t})`}>
            {y.ticks(4).map((t) => (
              <g key={t}>
                <line x1={0} x2={iw} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ink)" : "var(--hair-soft)"} />
                <text x={-10} y={y(t)} dy="0.32em" textAnchor="end">{yFormat(t)}</text>
              </g>
            ))}
            {x.ticks(Math.max(2, Math.floor(iw / 110))).map((t) => (
              <text key={+t} x={x(t)} y={ih + 20} textAnchor="middle">{xFormat(t)}</text>
            ))}
            {ordered.map((s) => (
              <path key={s.key} d={mk(s.points) ?? ""} fill="none" stroke={s.color} strokeWidth={s.width ?? 1.6}
                strokeLinejoin="round" strokeLinecap="round" opacity={hx && s.key !== focus ? 0.9 : 1} />
            ))}
            {ends.map(({ s, v, py }) => (
              <text key={s.key} x={iw + 10} y={py} dy="0.34em" style={{ fill: s.color === "var(--s-R1)" || s.color === "var(--s-B_lin)" ? "var(--slate)" : s.color, fontWeight: 600, fontSize: 12.5 }}>
                {s.label} <tspan style={{ fill: "var(--ink)", fontWeight: 500 }}>{fv(v)}</tspan>
              </text>
            ))}
            {hx && (
              <g>
                <line x1={x(hx)} x2={x(hx)} y1={-8} y2={ih} stroke="var(--ink)" strokeWidth={1} />
                {series.map((s) => {
                  const p = s.points.find((q) => +q.x === +hx);
                  return p?.y != null ? <circle key={s.key} cx={x(hx)} cy={y(p.y)} r={s.key === focus ? 5 : 3.5} fill={s.color} stroke="var(--fog)" strokeWidth={2} /> : null;
                })}
              </g>
            )}
            <rect width={iw} height={ih} fill="transparent" style={{ cursor: "crosshair" }} onPointerMove={move} onPointerLeave={leave} />
          </g>
        </svg>
      )}
      {tooltip && hx && (
        <div className="tooltip" style={{ left: m.l + x(hx), top: m.t }}>
          <div className="tt-title">{xFormat(hx)}</div>
          {series.map((s) => ({ s, p: s.points.find((q) => +q.x === +hx) })).filter((r) => r.p?.y != null)
            .sort((a, b) => (b.p!.y as number) - (a.p!.y as number))
            .map(({ s, p }) => <div className="tt-row" key={s.key}><span>{s.label}</span><b>{fv(p!.y as number)}</b></div>)}
        </div>
      )}
    </div>
  );
}
