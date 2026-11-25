import { useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { scaleLinear, scaleLog, scaleUtc } from "d3-scale";
import { area, curveLinear, curveMonotoneX, line } from "d3-shape";
import { bisector, extent, max, min } from "d3-array";
import { AxisTime, AxisY, css, dodge, Frame, labelWidth, LineKey, T, Tooltip } from "./core";

export type TSPoint = { x: Date; y: number | null };
export type TSSeries = { key: string; label: string; color: string; width?: number; dash?: string; points: TSPoint[] };
export type TSMarker = { x: Date; color: string; label: string };

/** Multi-series time chart: recessive grid, direct end labels (a legend row when narrow), crosshair tooltip,
 *  keyboard scrubbing, optional log y, area under one series, and event markers under the axis. */
export function TimeSeries({
  series, height = 360, yFormat, vFormat, xFormat, tooltipTitle, zero = false, logY = false, areaKey, markers = [],
  focus, yTitle, smooth = false, onScrub, label, endLabels = "auto", yDomain,
}: {
  series: TSSeries[]; height?: number; yFormat: (v: number) => string; vFormat?: (v: number) => string; xFormat: (d: Date) => string;
  tooltipTitle?: (d: Date) => ReactNode; zero?: boolean; logY?: boolean; areaKey?: string; markers?: TSMarker[]; focus?: string;
  yTitle?: string; smooth?: boolean; onScrub?: (i: number | null, x: Date | null) => void; label: string; endLabels?: "auto" | "off";
  yDomain?: [number, number];
}) {
  const [hi, setHi] = useState<number | null>(null);
  const fv = vFormat ?? yFormat;
  const xs = useMemo(() => {
    const all = new Map<number, Date>();
    series.forEach((s) => s.points.forEach((p) => all.set(+p.x, p.x)));
    return [...all.values()].sort((a, b) => +a - +b);
  }, [series]);
  const lookup = useMemo(() => series.map((s) => new Map(s.points.map((p) => [+p.x, p.y]))), [series]);
  const vals = series.flatMap((s) => s.points.map((p) => p.y).filter((v): v is number => v != null && (!logY || v > 0)));

  const top = yTitle ? 26 : 10, bottom = T.xTickRow + (markers.length ? 10 : 4);
  const ih = height - top - bottom;
  const lo = yDomain?.[0] ?? (logY ? Math.max(1e-6, min(vals) ?? 1) : Math.min(zero ? 0 : Infinity, min(vals) ?? 0));
  const hv = yDomain?.[1] ?? (max(vals) ?? 1);
  const y = (logY ? scaleLog().domain([lo, hv]) : scaleLinear().domain([lo, hv === lo ? lo + 1 : hv * (zero ? 1.04 : 1)])).nice().range([ih, 0]);
  const yTicks = logY
    ? (() => { const all = (y.ticks(10) as number[]).filter((t) => [1, 2, 5].includes(+(t / 10 ** Math.floor(Math.log10(t))).toFixed(6)));
        const step = Math.max(1, Math.ceil(all.length / 5)); return all.filter((_, i) => i % step === 0); })()
    : (y.ticks(5) as number[]);
  const left = labelWidth(yTicks.map(yFormat)) + T.tickGap + 4;
  const ends = series.map((s, i) => {
    const last = [...s.points].reverse().find((p) => p.y != null && (!logY || p.y > 0));
    return last ? { s, i, v: last.y as number } : null;
  }).filter((e): e is { s: TSSeries; i: number; v: number } => e != null);
  const endText = (e: { s: TSSeries; v: number }) => `${e.s.label}  ${fv(e.v)}`;
  const curve = smooth ? curveMonotoneX : curveLinear;

  const body = (w: number) => {
    const showEnds = endLabels === "auto" && w >= 560 && series.length > 0;
    const right = showEnds ? labelWidth(ends.map(endText)) + 18 : 12;
    const iw = Math.max(T.minPlot, w - left - right);
    const x = scaleUtc().domain(extent(xs) as [Date, Date]).range([0, iw]);
    const mk = line<TSPoint>().defined((p) => p.y != null && (!logY || p.y > 0)).x((p) => x(p.x)).y((p) => y(p.y as number)).curve(curve);
    const mkArea = area<TSPoint>().defined((p) => p.y != null && (!logY || p.y > 0)).x((p) => x(p.x)).y0(ih).y1((p) => y(p.y as number)).curve(curve);
    const endY = dodge(ends.map((e) => y(e.v)), 17, 0, ih);
    const hx = hi != null ? xs[hi] : null;
    const ordered = [...series].sort((a, b) => (a.key === focus ? 1 : b.key === focus ? -1 : 0));
    const move = (e: PointerEvent<SVGRectElement>) => {
      const i = bisector((d: Date) => +d).center(xs, +x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left));
      setHi(i); onScrub?.(i, xs[i]);
    };
    const leave = () => { setHi(null); onScrub?.(null, null); };
    const key = (e: KeyboardEvent<SVGGElement>) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") { if (e.key === "Escape") leave(); return; }
      e.preventDefault();
      const i = Math.max(0, Math.min(xs.length - 1, (hi ?? (e.key === "ArrowLeft" ? xs.length : -1)) + (e.key === "ArrowLeft" ? -1 : 1)));
      setHi(i); onScrub?.(i, xs[i]);
    };
    return {
      svg: (
        <g transform={`translate(${left},${top})`} tabIndex={0} onKeyDown={key} onBlur={leave} aria-label={`${label}. Use the arrow keys to read each date.`}>
          <AxisY y={y} ticks={yTicks} width={iw} format={yFormat} title={yTitle} zero={!logY} />
          <AxisTime x={x} height={ih} width={iw} format={xFormat} />
          {markers.map((m, i) => (
            <g key={i}>
              <line x1={x(m.x)} x2={x(m.x)} y2={ih} stroke={m.color} strokeOpacity={0.22} />
              <path d={`M${x(m.x)},${ih + 2}l-4.5,7h9z`} fill={m.color} />
            </g>
          ))}
          {series.filter((s) => s.key === areaKey).map((s) => <path key={`a${s.key}`} d={mkArea(s.points) ?? ""} fill={s.color} fillOpacity={0.12} />)}
          {ordered.map((s) => (
            <path key={s.key} d={mk(s.points) ?? ""} fill="none" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dash}
              strokeLinejoin="round" strokeLinecap={s.dash ? "butt" : "round"} />
          ))}
          {showEnds && ends.map((e, j) => (
            <g key={e.s.key} transform={`translate(${iw + 10},${endY[j]})`}>
              <line x1={-8} x2={-3} y1={y(e.v) - endY[j]} y2={0} stroke={e.s.color} strokeWidth={1} />
              <text dy="0.34em" className={css.endLabel}>{e.s.label}<tspan className={css.endValue} dx={6}>{fv(e.v)}</tspan></text>
            </g>
          ))}
          {hx && (
            <g>
              <line x1={x(hx)} x2={x(hx)} y1={0} y2={ih} className={css.crosshair} />
              {series.map((s, i) => {
                const v = lookup[i].get(+hx);
                return v != null && (!logY || v > 0) ? <circle key={s.key} cx={x(hx)} cy={y(v)} r={s.key === focus ? 5 : 4} fill={s.color} className={css.halo} /> : null;
              })}
            </g>
          )}
          <rect width={iw} height={ih} className={css.hit} onPointerMove={move} onPointerDown={move} onPointerLeave={leave} />
        </g>
      ),
      html: hx ? (
        <Tooltip x={left + x(hx)} y={top} frameWidth={w} title={tooltipTitle ? tooltipTitle(hx) : xFormat(hx)}
          rows={series.map((s, i) => ({ s, v: lookup[i].get(+hx) })).filter((r) => r.v != null)
            .sort((a, b) => (b.v as number) - (a.v as number))
            .map(({ s, v }) => ({ key: s.key, label: s.label, value: fv(v as number), color: s.color, dash: s.dash }))}
          note={markers.filter((m) => +m.x === +hx).map((m) => m.label).join("; ") || undefined} />
      ) : null,
    };
  };

  return (
    <div className={css.container}>
      {endLabels === "auto" && series.length > 1 && <NarrowLegend series={series} />}
      <Frame height={height} label={label}>{body}</Frame>
    </div>
  );
}

/** Shown only when the chart is narrower than 560px, where end labels give way to a legend row (a container query decides). */
function NarrowLegend({ series }: { series: TSSeries[] }) {
  return (
    <div className={`${css.legend} ${css.narrowOnly}`}>
      {series.map((s) => <span key={s.key} className={css.legendItem}><LineKey color={s.color} dash={s.dash} />{s.label}</span>)}
    </div>
  );
}
