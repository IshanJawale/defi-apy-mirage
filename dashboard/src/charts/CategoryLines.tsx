import { useState } from "react";
import { scaleLinear, scalePoint } from "d3-scale";
import { line } from "d3-shape";
import { AxisY, css, distinctFormat, Frame, labelWidth, T, Tooltip } from "./core";

export type CatSeries = { key: string; label: string; color: string; dash?: string; values: (number | null)[] };

/** Points joined by lines over a small ordered category axis (list size K, or the λ grid). The locked or selected
 *  category is marked with a pink band; hovering a category reads every series at once. */
export function CategoryLines({ xs, series, height = 260, yFormat, xTitle, yTitle, highlight, highlightLabel, zero = false, label, decimals }: {
  xs: (string | number)[]; series: CatSeries[]; height?: number; yFormat: (v: number) => string; xTitle: string; yTitle?: string;
  highlight?: string | number; highlightLabel?: string; zero?: boolean; label: string; decimals?: (v: number, dec: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const vals = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.05 || 1;
  const top = yTitle ? 26 : 12, bottom = T.xTickRow + 20;
  const ih = height - top - bottom;
  const y = scaleLinear().domain([zero ? Math.min(0, lo) : lo - pad, hi + pad]).nice(4).range([ih, 0]);
  const ticks = y.ticks(4);
  const fmt = decimals ? distinctFormat(ticks, yFormat, decimals) : yFormat;
  const left = labelWidth(ticks.map(fmt)) + T.tickGap + 4;
  const hiKey = highlight != null ? String(highlight) : null;
  return (
    <Frame height={height} label={label}>
      {(w) => {
        const iw = Math.max(T.minPlot, w - left - 12);
        const x = scalePoint<string>().domain(xs.map(String)).range([0, iw]).padding(0.45);
        const mk = line<[string, number | null]>().defined((p) => p[1] != null).x((p) => x(p[0])!).y((p) => y(p[1] as number));
        return {
          svg: (
            <g transform={`translate(${left},${top})`}>
              {hiKey != null && x(hiKey) != null && (
                <g>
                  <rect x={x(hiKey)! - Math.min(x.step() * 0.32, 28)} width={Math.min(x.step() * 0.64, 56)} y={0} height={ih} className={css.selectBand} />
                  {highlightLabel && <text x={x(hiKey)!} y={-8} textAnchor="middle" className={css.muted}>{highlightLabel}</text>}
                </g>
              )}
              <AxisY y={y} ticks={ticks} width={iw} format={fmt} title={yTitle} zero={zero} />
              <line x2={iw} y1={ih} y2={ih} className={css.domain} />
              {xs.map((c) => <text key={String(c)} x={x(String(c))} y={ih + 18} textAnchor="middle" className={String(c) === hiKey ? css.tickStrong : css.tick}>{String(c)}</text>)}
              <text x={iw} y={ih + 38} textAnchor="end" className={css.axisTitle}>{xTitle}</text>
              {series.map((s) => (
                <g key={s.key}>
                  <path d={mk(xs.map((c, i) => [String(c), s.values[i]])) ?? ""} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dash} />
                  {s.values.map((v, i) => v != null && (
                    <circle key={i} cx={x(String(xs[i]))} cy={y(v)} r={hover === i ? 5.5 : 4} fill={s.color} className={css.halo} />
                  ))}
                </g>
              ))}
              {xs.map((c, i) => (
                <rect key={`h${i}`} x={x(String(c))! - x.step() / 2} width={x.step()} height={ih} className={css.hit}
                  onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onPointerDown={() => setHover(i)} />
              ))}
            </g>
          ),
          html: hover != null ? (
            <Tooltip x={left + x(String(xs[hover]))!} y={top} frameWidth={w} title={`${xTitle.split(",")[0]} = ${xs[hover]}`}
              rows={series.filter((s) => s.values[hover] != null).map((s) => ({ key: s.key, label: s.label, value: yFormat(s.values[hover] as number), color: s.color, dash: s.dash }))} />
          ) : null,
        };
      }}
    </Frame>
  );
}
