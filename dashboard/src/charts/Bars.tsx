import { useState, type ReactNode } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { AxisY, css, Frame, labelWidth, T, Tooltip, type TooltipRow } from "./core";
import pb from "./PairedBars.module.css";

export type ColBar = { key: string; v: number; color: string };

/** Vertical bars on a band axis, coloured per datum by category (e.g. training / validation / holdout). */
export function ColumnBars({ data, height = 280, yFormat, tickLabel, tooltip, label, yTitle }: {
  data: ColBar[]; height?: number; yFormat: (v: number) => string; tickLabel: (key: string, i: number, step: number) => string | null;
  tooltip: (d: ColBar) => { title: ReactNode; rows: TooltipRow[] }; label: string; yTitle?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const top = yTitle ? 26 : 10, bottom = T.xTickRow + 2, ih = height - top - bottom;
  const y = scaleLinear().domain([0, Math.max(1, ...data.map((d) => d.v))]).nice(5).range([ih, 0]);
  const ticks = y.ticks(5);
  const left = labelWidth(ticks.map(yFormat)) + T.tickGap + 4;
  return (
    <Frame height={height} label={label}>
      {(w) => {
        const iw = Math.max(T.minPlot, w - left - 8);
        const x = scaleBand<string>().domain(data.map((d) => d.key)).range([0, iw]).paddingInner(0.22).paddingOuter(0.05);
        const step = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(iw / 62))));
        const bw = x.bandwidth(), r = 0; // square bars: the language has no rounded corners
        const hv = hover != null ? data[hover] : null;
        const tip = hv ? tooltip(hv) : null;
        return {
          svg: (
            <g transform={`translate(${left},${top})`}>
              <AxisY y={y} ticks={ticks} width={iw} format={yFormat} title={yTitle} />
              {data.map((d, i) => {
                const bx = x(d.key)!, y1 = y(d.v), h = ih - y1, rr = Math.min(r, h);
                return <path key={d.key} d={`M${bx},${ih}V${y1 + rr}Q${bx},${y1} ${bx + rr},${y1}H${bx + bw - rr}Q${bx + bw},${y1} ${bx + bw},${y1 + rr}V${ih}Z`}
                  fill={d.color} opacity={hover == null || hover === i ? 1 : 0.5} />;
              })}
              {data.map((d, i) => { const t = tickLabel(d.key, i, step); return t ? <text key={`t${d.key}`} x={x(d.key)! + bw / 2} y={ih + 18} textAnchor="middle" className={css.tick}>{t}</text> : null; })}
              {data.map((d, i) => <rect key={`h${d.key}`} x={x(d.key)! - (x.step() - bw) / 2} width={x.step()} height={ih} className={css.hit}
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onPointerDown={() => setHover(i)} />)}
            </g>
          ),
          html: tip && hv ? <Tooltip x={left + x(hv.key)! + bw / 2} y={top} frameWidth={w} title={tip.title} rows={tip.rows} /> : null,
        };
      }}
    </Frame>
  );
}

export type PairRow = { key: string; label: string; values: { key: string; label: string; v: number; color: string; text: string }[] };

/** Horizontal paired bars: each measure gets its own row and its own scale (never two measures on one axis).
 *  HTML, not SVG: these are short, labelled, and must wrap on phones. */
export function PairedBars({ rows, className }: { rows: PairRow[]; className?: string }) {
  return (
    <div className={`${pb.root} ${className ?? ""}`}>
      {rows.map((r) => {
        const top = Math.max(...r.values.map((v) => Math.abs(v.v)), 1e-9);
        return (
          <div key={r.key} className={pb.measure}>
            <div className={pb.title}>{r.label}</div>
            {r.values.map((v) => (
              <div key={v.key} className={pb.row}>
                <span className={pb.label}>{v.label}</span>
                <span className={pb.track}><span className={pb.bar} style={{ width: `${(Math.abs(v.v) / top) * 100}%`, background: v.color }} /></span>
                <span className={pb.value}>{v.text}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
