import { useId, useMemo, useState, type ReactNode } from "react";
import { scaleLinear, scaleLog, scaleUtc } from "d3-scale";
import { area, curveLinear, curveMonotoneX, line } from "d3-shape";
import { bisector, extent, max, min } from "d3-array";
import { useWidth } from "../components/ui";

export type Pt = { x: Date; y: number | null };
export type Series = { key: string; label: string; color: string; points: Pt[]; dashed?: boolean; width?: number };
export type Marker = { x: Date; color: string; label: string };

/** Multi-series time chart: thin lines, optional gradient area under one series, crosshair tooltip,
 *  endpoint labels nudged apart, optional markers (vertical rules), optional log y. */
export function LineChart({
  series, height = 300, yFormat = (v) => v.toFixed(1), xFormat, area: areaKey, markers = [], yLog = false,
  endLabels = true, smooth = false, zero = false, yTitle, tooltipTitle, yDomain,
}: {
  series: Series[]; height?: number; yFormat?: (v: number) => string; xFormat: (d: Date) => string; area?: string;
  markers?: Marker[]; yLog?: boolean; endLabels?: boolean; smooth?: boolean; zero?: boolean; yTitle?: string;
  tooltipTitle?: (d: Date) => ReactNode; yDomain?: [number, number];
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const gid = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const m = { t: 12, r: endLabels ? 56 : 14, b: 26, l: 48 };
  const iw = Math.max(10, w - m.l - m.r), ih = height - m.t - m.b;

  const xs = useMemo(() => {
    const all = new Map<number, Date>();
    series.forEach((s) => s.points.forEach((p) => all.set(+p.x, p.x)));
    return [...all.values()].sort((a, b) => +a - +b);
  }, [series]);
  const vals = series.flatMap((s) => s.points.map((p) => p.y).filter((v): v is number => v != null && (!yLog || v > 0)));
  const x = scaleUtc().domain(extent(xs) as [Date, Date]).range([0, iw]);
  const lo = yDomain?.[0] ?? (yLog ? Math.max(1e-6, min(vals) ?? 1) : Math.min(zero ? 0 : Infinity, min(vals) ?? 0));
  const hi = yDomain?.[1] ?? (max(vals) ?? 1);
  const y = (yLog ? scaleLog().domain([lo, hi]) : scaleLinear().domain([lo, hi === lo ? lo + 1 : hi])).nice().range([ih, 0]);
  const curve = smooth ? curveMonotoneX : curveLinear;
  const mk = line<Pt>().defined((p) => p.y != null && (!yLog || p.y > 0)).x((p) => x(p.x)).y((p) => y(p.y as number)).curve(curve);
  const mkArea = area<Pt>().defined((p) => p.y != null).x((p) => x(p.x)).y0(ih).y1((p) => y(p.y as number)).curve(curve);

  // endpoint labels, nudged so converging lines never stack their names
  const ends = series
    .map((s) => { const last = [...s.points].reverse().find((p) => p.y != null); return last ? { s, py: y(last.y as number) } : null; })
    .filter(Boolean)
    .sort((a, b) => a!.py - b!.py) as { s: Series; py: number }[];
  for (let i = 1; i < ends.length; i++) ends[i].py = Math.max(ends[i].py, ends[i - 1].py + 14);

  const bis = bisector((d: Date) => +d).center;
  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const bx = e.currentTarget.getBoundingClientRect();
    setHover(bis(xs, +x.invert(e.clientX - bx.left)));
  };
  const hx = hover != null ? xs[hover] : null;
  const yTicks = yLog
    ? (() => { const all = (y.ticks(10) as number[]).filter((t) => [1, 2, 5].includes(+(t / 10 ** Math.floor(Math.log10(t))).toFixed(6)));
        const step = Math.max(1, Math.ceil(all.length / 5)); return all.filter((_, i) => i % step === 0); })()
    : y.ticks(5);
  const xTicks = x.ticks(Math.max(2, Math.floor(iw / 90)));

  return (
    <div className="chart" ref={ref} style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`g-${gid}-${s.key}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <g transform={`translate(${m.l},${m.t})`}>
            {yTicks.map((t) => (
              <g key={t} className="tick" transform={`translate(0,${y(t)})`}>
                <line x2={iw} />
                <text x={-10} dy="0.32em" textAnchor="end">{yLog ? yFormat(t) : yFormat(t)}</text>
              </g>
            ))}
            {yTitle && <text x={-m.l + 2} y={-2} style={{ fontSize: 10.5 }}>{yTitle}</text>}
            {xTicks.map((t) => (
              <text key={+t} x={x(t)} y={ih + (markers.length ? 21 : 18)} textAnchor="middle">{xFormat(t)}</text>
            ))}
            {zero && !yLog && y.domain()[0] < 0 && <line x2={iw} y1={y(0)} y2={y(0)} className="axis-line" />}
            {markers.map((mk_, i) => (
              <g key={i}>
                <line x1={x(mk_.x)} x2={x(mk_.x)} y2={ih} stroke={mk_.color} strokeWidth={1} opacity={0.16} />
                <path d={`M${x(mk_.x)},${ih + 1}l-4,7h8z`} fill={mk_.color} />
              </g>
            ))}
            <g>
              {series.filter((s) => s.key === areaKey).map((s) => (
                <path key={`a-${s.key}`} d={mkArea(s.points) ?? ""} fill={`url(#g-${gid}-${s.key})`} />
              ))}
              {series.map((s) => (
                <path key={s.key} d={mk(s.points) ?? ""} fill="none" stroke={s.color}
                  strokeWidth={s.width ?? 2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "4 4" : undefined} />
              ))}
            </g>
            {endLabels && ends.map(({ s, py }) => (
              <text key={s.key} x={iw + 8} y={py} dy="0.32em" style={{ fill: s.color, fontWeight: 650, fontSize: 11.5 }}>{s.label}</text>
            ))}
            {hx && (
              <g>
                <line x1={x(hx)} x2={x(hx)} y2={ih} stroke="var(--hair)" />
                {series.map((s) => {
                  const p = s.points.find((q) => +q.x === +hx);
                  return p?.y != null && (!yLog || p.y > 0) ? (
                    <circle key={s.key} cx={x(hx)} cy={y(p.y)} r={4.5} fill={s.color} stroke="var(--paper)" strokeWidth={2} />
                  ) : null;
                })}
              </g>
            )}
            <rect width={iw} height={ih} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
          </g>
        </svg>
      )}
      {hx && (
        <div className="tooltip" style={{ left: m.l + x(hx), top: m.t + 8 }}>
          <div className="tt-title">{tooltipTitle ? tooltipTitle(hx) : xFormat(hx)}</div>
          {series
            .map((s) => ({ s, p: s.points.find((q) => +q.x === +hx) }))
            .filter((r) => r.p?.y != null)
            .sort((a, b) => (b.p!.y as number) - (a.p!.y as number))
            .map(({ s, p }) => (
              <div className="tt-row" key={s.key}>
                <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span className="dot" style={{ background: s.color }} />{s.label}</span>
                <b>{yFormat(p!.y as number)}</b>
              </div>
            ))}
          {markers.filter((mk_) => +mk_.x === +hx).map((mk_, i) => <div key={i} className="tt-row" style={{ marginTop: 4 }}>{mk_.label}</div>)}
        </div>
      )}
    </div>
  );
}
