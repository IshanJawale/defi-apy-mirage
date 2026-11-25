import { useState, type KeyboardEvent, type ReactNode } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { AxisY, css, Frame, labelWidth, T, Tooltip, type TooltipRow } from "./core";

export type BarDatum = { key: string; v: number | null };

/** Bars on a band axis that may go either side of zero: the monthly B − A gap, or eligible counts.
 *  Optional mean line and confidence band; optional selection (the Explorer's month picker). */
export function DivergingBars({
  data, height = 220, yFormat, tickLabel, mean, ci, selected, onSelect, tooltip, posColor = "var(--s-B)", negColor = "var(--s-A)",
  label, yTitle, yearMarks = true, compact = false,
}: {
  data: BarDatum[]; height?: number; yFormat: (v: number) => string; tickLabel: (key: string, i: number) => string | null;
  mean?: number; ci?: [number, number]; selected?: string | null; onSelect?: (key: string) => void;
  tooltip?: (key: string, v: number | null) => { title: ReactNode; rows: TooltipRow[]; note?: ReactNode }; posColor?: string; negColor?: string;
  label: string; yTitle?: string; yearMarks?: boolean; compact?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const vals = data.map((d) => d.v ?? 0);
  const lo = Math.min(0, ...vals, ci?.[0] ?? 0), hi = Math.max(0, ...vals, ci?.[1] ?? 0);
  const top = yTitle ? 24 : 8, bottom = T.xTickRow + 2;
  const ih = height - top - bottom;
  const y = scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).nice(compact ? 3 : 5).range([ih, 0]);
  const ticks = y.ticks(compact ? 3 : 5);
  const left = labelWidth(ticks.map(yFormat)) + T.tickGap + 4;
  const selIdx = selected != null ? data.findIndex((d) => d.key === selected) : -1;

  const key = (e: KeyboardEvent<SVGGElement>) => {
    if (!onSelect || (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End")) return;
    e.preventDefault();
    const cur = selIdx < 0 ? data.length - 1 : selIdx;
    const j = e.key === "Home" ? 0 : e.key === "End" ? data.length - 1 : Math.max(0, Math.min(data.length - 1, cur + (e.key === "ArrowLeft" ? -1 : 1)));
    onSelect(data[j].key);
  };

  return (
    <Frame height={height} label={label}>
      {(w) => {
        const iw = Math.max(T.minPlot, w - left - 8);
        const x = scaleBand<string>().domain(data.map((d) => d.key)).range([0, iw]).paddingInner(compact ? 0.18 : 0.26).paddingOuter(0.08);
        const bw = x.bandwidth(), r = 0; // square bars: the language has no rounded corners
        const path = (v: number, bx: number) => {
          const y0 = y(0), y1 = y(v), h = Math.abs(y1 - y0);
          if (h < 1) return `M${bx},${y0 - 0.5}h${bw}v1h${-bw}z`;
          const rr = Math.min(r, h), s = v >= 0 ? 1 : -1; // rounded at the data end, square at the baseline
          return `M${bx},${y0}V${y1 + s * rr}Q${bx},${y1} ${bx + rr},${y1}H${bx + bw - rr}Q${bx + bw},${y1} ${bx + bw},${y1 + s * rr}V${y0}Z`;
        };
        const hv = hover != null ? data[hover] : null;
        const tip = hv && tooltip ? tooltip(hv.key, hv.v) : null;
        return {
          svg: (
            <g transform={`translate(${left},${top})`} tabIndex={onSelect ? 0 : undefined} onKeyDown={key}
              aria-label={onSelect ? `${label}. Use the arrow keys to change the selection.` : undefined}>
              <AxisY y={y} ticks={ticks} width={iw} format={yFormat} title={yTitle} />
              {ci && <rect x={0} width={iw} y={y(ci[1])} height={Math.max(1, y(ci[0]) - y(ci[1]))} fill={posColor} fillOpacity={0.1} />}
              {selIdx >= 0 && <rect x={x(data[selIdx].key)! - (x.step() - bw) / 2} width={x.step()} y={-top} height={ih + top + 4} className={css.selectBand} />}
              {data.map((d, i) => d.v == null ? null : (
                <path key={d.key} d={path(d.v, x(d.key)!)} fill={d.v >= 0 ? posColor : negColor}
                  opacity={hover == null || hover === i || i === selIdx ? 1 : 0.55} />
              ))}
              <line x2={iw} y1={y(0)} y2={y(0)} className={css.base} />
              {mean != null && <g>
                <line x2={iw} y1={y(mean)} y2={y(mean)} stroke={posColor} strokeWidth={1.5} strokeDasharray="5 3" />
                <text x={iw} y={y(mean) - 6} textAnchor="end" className={css.valueLabel}>mean {yFormat(mean)}</text>
              </g>}
              {data.map((d, i) => {
                const t = tickLabel(d.key, i);
                const isYear = yearMarks && d.key.slice(5, 7) === "01" && i > 0;
                return (
                  <g key={`t${d.key}`}>
                    {isYear && <line x1={x(d.key)! - (x.step() - bw) / 2} x2={x(d.key)! - (x.step() - bw) / 2} y1={0} y2={ih + T.xTickRow} className={css.domain} />}
                    {t && <text x={x(d.key)! + bw / 2} y={ih + T.xTickRow - 4} textAnchor="middle" className={i === selIdx ? css.tickStrong : css.tick}>{t}</text>}
                  </g>
                );
              })}
              {data.map((d, i) => (
                <rect key={`h${d.key}`} x={x(d.key)! - (x.step() - bw) / 2} width={x.step()} y={-top} height={ih + top + T.xTickRow}
                  className={onSelect ? css.hitPointer : css.hit} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
                  onClick={() => onSelect?.(d.key)} />
              ))}
            </g>
          ),
          html: tip && hv ? <Tooltip x={left + x(hv.key)! + bw / 2} y={top} frameWidth={w} title={tip.title} rows={tip.rows} note={tip.note} /> : null,
        };
      }}
    </Frame>
  );
}
