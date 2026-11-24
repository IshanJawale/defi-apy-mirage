import { useId, useState, type ReactNode } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { area, curveMonotoneX, line } from "d3-shape";
import { max, min } from "d3-array";
import { useWidth } from "../components/ui";

/* ------------------------------------------------------------------------------------------ sparkline */
export function Sparkline({ values, color, width = 120, height = 36 }: { values: number[]; color: string; width?: number; height?: number }) {
  const gid = useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const x = scaleLinear().domain([0, values.length - 1]).range([2, width - 2]);
  const y = scaleLinear().domain([min(values)!, max(values)!]).range([height - 3, 3]);
  const pts = values.map((v, i) => [x(i), y(v)] as [number, number]);
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      <defs>
        <linearGradient id={`sp-${gid}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.3} /><stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={area().y0(height).curve(curveMonotoneX)(pts) ?? ""} fill={`url(#sp-${gid})`} />
      <path d={line().curve(curveMonotoneX)(pts) ?? ""} fill="none" stroke={color} strokeWidth={1.8} />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={2.6} fill={color} />
    </svg>
  );
}

/* ------------------------------------------------------------------------------------------ gap bars */
/** Monthly paired differences as diverging bars, with the bootstrap interval of the mean as a band. */
export function GapBars({ data, mean, ci, height = 280, posColor, negColor, xFormat, yFormat }: {
  data: { x: string; v: number }[]; mean: number; ci: [number, number]; height?: number; posColor: string; negColor: string;
  xFormat: (s: string) => string; yFormat: (v: number) => string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const m = { t: 10, r: 12, b: 26, l: 44 };
  const iw = Math.max(10, w - m.l - m.r), ih = height - m.t - m.b;
  const x = scaleBand<string>().domain(data.map((d) => d.x)).range([0, iw]).paddingInner(0.28).paddingOuter(0.1);
  const lo = Math.min(0, ci[0], min(data, (d) => d.v) ?? 0), hi = Math.max(0, ci[1], max(data, (d) => d.v) ?? 0);
  const y = scaleLinear().domain([lo, hi]).nice().range([ih, 0]);
  const r = Math.min(4, x.bandwidth() / 2);
  const bar = (v: number, bx: number) => {
    const y0 = y(0), y1 = y(v), h = Math.abs(y1 - y0), bw = x.bandwidth();
    if (h < 0.5) return `M${bx},${y0}h${bw}`;
    const rr = Math.min(r, h);
    return v >= 0
      ? `M${bx},${y0}V${y1 + rr}Q${bx},${y1} ${bx + rr},${y1}H${bx + bw - rr}Q${bx + bw},${y1} ${bx + bw},${y1 + rr}V${y0}Z`
      : `M${bx},${y0}V${y1 - rr}Q${bx},${y1} ${bx + rr},${y1}H${bx + bw - rr}Q${bx + bw},${y1} ${bx + bw},${y1 - rr}V${y0}Z`;
  };
  const step = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(iw / 60))));
  return (
    <div className="chart" ref={ref} style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height}>
          <g transform={`translate(${m.l},${m.t})`}>
            {y.ticks(5).map((t) => (
              <g key={t} className="tick" transform={`translate(0,${y(t)})`}><line x2={iw} /><text x={-10} dy="0.32em" textAnchor="end">{yFormat(t)}</text></g>
            ))}
            <rect x={0} width={iw} y={y(ci[1])} height={Math.max(1, y(ci[0]) - y(ci[1]))} fill={posColor} opacity={0.12} rx={4} />
            {data.map((d, i) => (
              <path key={d.x} d={bar(d.v, x(d.x)!)} fill={d.v >= 0 ? posColor : negColor} opacity={hover == null || hover === i ? 1 : 0.45}
                style={{ transition: "opacity .15s" }} />
            ))}
            <line x2={iw} y1={y(0)} y2={y(0)} className="axis-line" />
            <line x2={iw} y1={y(mean)} y2={y(mean)} stroke={posColor} strokeWidth={2} strokeDasharray="0" />
            {data.map((d, i) => i % step === 0 && (
              <text key={d.x} x={x(d.x)! + x.bandwidth() / 2} y={ih + 18} textAnchor="middle">{xFormat(d.x)}</text>
            ))}
            {data.map((d, i) => (
              <rect key={`h-${d.x}`} x={x(d.x)! - (x.step() - x.bandwidth()) / 2} width={x.step()} height={ih} fill="transparent"
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />
            ))}
          </g>
        </svg>
      )}
      {hover != null && (
        <div className="tooltip" style={{ left: m.l + x(data[hover].x)! + x.bandwidth() / 2, top: m.t + y(Math.max(0, data[hover].v)) }}>
          <div className="tt-title">{xFormat(data[hover].x)}</div>
          <div className="tt-row"><span>B − A</span><b>{yFormat(data[hover].v)}</b></div>
          <div className="tt-row"><span>{data[hover].v >= 0 ? "B ahead" : "A ahead"}</span></div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ intervals */
export type IntervalRow = { label: string; mean: number; lo: number; hi: number; color: string; note?: string };
/** Dot + 95% interval per row, grouped, with a zero line. */
export function Intervals({ groups, format }: { groups: { title: string; rows: IntervalRow[] }[]; format: (v: number) => string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const all = groups.flatMap((g) => g.rows);
  const lo = Math.min(0, ...all.map((r) => r.lo)), hi = Math.max(0, ...all.map((r) => r.hi));
  const labelW = 150, valueW = 150, iw = Math.max(40, w - labelW - valueW);
  const x = scaleLinear().domain([lo, hi]).nice().range([0, iw]);
  const rowH = 30;
  return (
    <div ref={ref} className="chart">
      {w > 0 && groups.map((g) => (
        <div key={g.title} style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 620, fontSize: 13, marginBottom: 4 }}>{g.title}</div>
          <svg width={w} height={g.rows.length * rowH + 20}>
            <g transform={`translate(${labelW},0)`}>
              {x.ticks(6).map((t) => (
                <g key={t} className="tick"><line x1={x(t)} x2={x(t)} y2={g.rows.length * rowH} />
                  <text x={x(t)} y={g.rows.length * rowH + 14} textAnchor="middle">{format(t)}</text></g>
              ))}
              <line x1={x(0)} x2={x(0)} y2={g.rows.length * rowH} className="axis-line" strokeWidth={1.5} />
              {g.rows.map((r, i) => (
                <g key={r.label} transform={`translate(0,${i * rowH + rowH / 2})`}>
                  <text x={-12} dy="0.32em" textAnchor="end" style={{ fill: "var(--ink-2)", fontSize: 12 }}>{r.label}</text>
                  <line x1={x(r.lo)} x2={x(r.hi)} stroke={r.color} strokeWidth={3} strokeLinecap="round" />
                  <circle cx={x(r.mean)} r={6} fill={r.color} stroke="var(--paper)" strokeWidth={2} />
                  <text x={iw + 12} dy="0.32em" style={{ fill: "var(--ink)", fontWeight: 600, fontSize: 12 }}>
                    {format(r.mean)} <tspan style={{ fill: "var(--slate)", fontWeight: 450 }}>[{format(r.lo)}, {format(r.hi)}]</tspan>
                  </text>
                </g>
              ))}
            </g>
          </svg>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ horizontal bars */
export function HBars({ rows, format, max: mx }: { rows: { label: ReactNode; value: number; color: string; key: string }[]; format: (v: number) => string; max?: number }) {
  const top = mx ?? Math.max(...rows.map((r) => r.value), 1e-9);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {rows.map((r) => (
        <div key={r.key} style={{ display: "grid", gridTemplateColumns: "92px 1fr 64px", gap: 10, alignItems: "center" }}>
          <div style={{ fontSize: 12.5, color: "var(--ink-2)", fontWeight: 560 }}>{r.label}</div>
          <div style={{ background: "var(--wash)", borderRadius: 6, height: 10, overflow: "hidden" }}>
            <div style={{ width: `${Math.max(0, (r.value / top) * 100)}%`, height: "100%", background: r.color, borderRadius: 6,
              transition: "width .6s cubic-bezier(.3,.7,.2,1)" }} />
          </div>
          <div className="num" style={{ textAlign: "right", fontWeight: 600, fontSize: 12.5 }}>{format(r.value)}</div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ ring */
export function Ring({ value, total, color, size = 64, label }: { value: number; total: number; color: string; size?: number; label?: ReactNode }) {
  const r = size / 2 - 5, c = 2 * Math.PI * r, frac = total ? value / total : 0;
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--wash)" strokeWidth={6} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round"
          strokeDasharray={`${c * frac} ${c}`} style={{ transition: "stroke-dasharray .8s" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontWeight: 700, fontSize: 13 }}>{label}</div>
    </div>
  );
}
