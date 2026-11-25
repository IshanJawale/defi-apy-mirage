import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ScaleLinear, ScaleLogarithmic, ScaleTime } from "d3-scale";
import s from "./chart.module.css";

export const css = s;

/* ------------------------------------------------------------------ sizing */
/** Track an element's content width; charts derive tick density, margins and label placement from it. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Chart typography constants (px). The tick face is 12px Fragment Mono: 0.6em, ~7.2px per glyph. */
export const T = { tick: 12, glyph: 7.3, tickGap: 8, axisTitle: 18, xTickRow: 24, minPlot: 40 };
/** Width a tick label needs, measured from its length. Used to size the left margin instead of a fixed number. */
export const labelWidth = (labels: string[]) => Math.ceil(Math.max(0, ...labels.map((l) => l.length)) * T.glyph);
/** How many x ticks fit without collisions, given the widest label. */
export const xTickCount = (innerWidth: number, sample = "Mmm ’00") => Math.max(2, Math.floor(innerWidth / (sample.length * T.glyph + 28)));

export type Drawn = { svg: ReactNode; html?: ReactNode };
/** The responsive container every chart renders in: measures width, hands it to the render prop, hosts HTML overlays (tooltips). */
export function Frame({ height, label, children, className }: {
  height: number; label: string; children: (w: number) => Drawn; className?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const drawn = w > 0 ? children(w) : null;
  return (
    <div ref={ref} className={`${s.frame} ${className ?? ""}`} style={{ height }}>
      {drawn && <svg width={w} height={height} role="img" aria-label={label}>{drawn.svg}</svg>}
      {drawn?.html}
    </div>
  );
}

/* ------------------------------------------------------------------ axes */
type YScale = ScaleLinear<number, number> | ScaleLogarithmic<number, number>;
/** Horizontal gridlines with labels on the left. The zero line (if in range) is drawn strong. */
export function AxisY({ y, ticks, width, format, title, zero = true }: {
  y: YScale; ticks: number[]; width: number; format: (v: number) => string; title?: string; zero?: boolean;
}) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t} transform={`translate(0,${y(t)})`}>
          <line x2={width} className={zero && t === 0 ? s.base : s.grid} />
          <text x={-T.tickGap} dy="0.32em" textAnchor="end" className={s.tick}>{format(t)}</text>
        </g>
      ))}
      {title && <text x={0} y={y.range()[1] - 14} className={s.axisTitle}>{title}</text>}
    </g>
  );
}

/** Tick labels under the plot for a time axis. */
export function AxisTime({ x, height, width, format, count, title }: {
  x: ScaleTime<number, number>; height: number; width: number; format: (d: Date) => string; count?: number; title?: string;
}) {
  const ticks = x.ticks(count ?? xTickCount(width));
  return (
    <g transform={`translate(0,${height})`}>
      <line x2={width} className={s.domain} />
      {ticks.map((t) => <text key={+t} x={x(t)} y={T.xTickRow - 4} textAnchor="middle" className={s.tick}>{format(t)}</text>)}
      {title && <text x={width} y={T.xTickRow + 14} textAnchor="end" className={s.axisTitle}>{title}</text>}
    </g>
  );
}

/** "Nice" linear ticks that never print the same label twice (narrow ranges get more decimals). */
export function distinctFormat(ticks: number[], format: (v: number) => string, fallback: (v: number, dec: number) => string) {
  const labels = ticks.map(format);
  if (new Set(labels).size === labels.length) return format;
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
  const dec = Math.max(0, Math.ceil(-Math.log10(step)));
  return (v: number) => fallback(v, dec);
}

/* ------------------------------------------------------------------ tooltip */
export type TooltipRow = { key: string; label: ReactNode; value: ReactNode; color?: string; dash?: string };
/** Positioned inside the chart frame; flips to stay within it. */
export function Tooltip({ x, y, frameWidth, title, rows, note }: {
  x: number; y: number; frameWidth: number; title: ReactNode; rows: TooltipRow[]; note?: ReactNode;
}) {
  const right = x > frameWidth * 0.62;
  const style = { left: right ? undefined : x + 14, right: right ? frameWidth - x + 14 : undefined, top: Math.max(0, y) };
  return (
    <div className={s.tooltip} style={style} role="status">
      <div className={s.ttTitle}>{title}</div>
      {rows.map((r) => (
        <div className={s.ttRow} key={r.key}>
          <span className={s.ttKey}>{r.color && <LineKey color={r.color} dash={r.dash} />}{r.label}</span><b>{r.value}</b>
        </div>
      ))}
      {note && <div className={s.ttNote}>{note}</div>}
    </div>
  );
}

export const LineKey = ({ color, dash }: { color: string; dash?: string }) => (
  <svg width="14" height="6" aria-hidden><line x1="0" x2="14" y1="3" y2="3" stroke={color} strokeWidth="2.5" strokeDasharray={dash} /></svg>
);

/** Spread labels vertically so none overlap (end labels, slope labels). Returns adjusted positions in input order. */
export function dodge(ys: number[], gap: number, min = -Infinity, max = Infinity): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const out = new Array<number>(ys.length);
  let last = min - gap;
  for (const o of order) { const p = Math.max(o.y, last + gap); out[o.i] = p; last = p; }
  const over = last - max; // pull the stack back up if it ran past the bottom
  if (over > 0) for (let i = 0; i < out.length; i++) out[i] -= over;
  return out;
}

export const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
