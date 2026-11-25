import { useState } from "react";
import { scaleLinear, scaleSqrt } from "d3-scale";
import { AxisY, css, Frame, labelWidth, T, Tooltip, type TooltipRow } from "./core";

export type ScatterPoint = { id: number; x: number; y: number; size: number; color: string };

/** A bubble scatter (area ∝ size). Selecting a bubble is shared with a linked view through `selected` / `onSelect`. */
export function Scatter({ points, height = 340, xFormat, yFormat, xTitle, yTitle, selected, onSelect, onHover, tooltip, label }: {
  points: ScatterPoint[]; height?: number; xFormat: (v: number) => string; yFormat: (v: number) => string; xTitle: string; yTitle: string;
  selected: number | null; onSelect: (id: number | null) => void; onHover?: (id: number | null) => void;
  tooltip: (id: number) => { title: string; rows: TooltipRow[] }; label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const top = 26, bottom = T.xTickRow + 20, ih = height - top - bottom;
  const y = scaleLinear().domain([0, Math.max(...points.map((p) => p.y)) * 1.08]).nice(5).range([ih, 0]);
  const ticks = y.ticks(5);
  const left = labelWidth(ticks.map(yFormat)) + T.tickGap + 4;
  const r = scaleSqrt().domain([0, Math.max(...points.map((p) => p.size))]).range([2, 15]);
  const set = (id: number | null) => { setHover(id); onHover?.(id); };
  return (
    <Frame height={height} label={label}>
      {(w) => {
        const iw = Math.max(T.minPlot, w - left - 16);
        const x = scaleLinear().domain([0, Math.max(...points.map((p) => p.x)) * 1.05]).nice(5).range([0, iw]);
        const hp = hover != null ? points.find((p) => p.id === hover) : null;
        const tip = hp ? tooltip(hp.id) : null;
        return {
          svg: (
            <g transform={`translate(${left},${top})`}>
              <AxisY y={y} ticks={ticks} width={iw} format={yFormat} title={yTitle} />
              <line x2={iw} y1={ih} y2={ih} className={css.domain} />
              {x.ticks(5).map((t) => <text key={t} x={x(t)} y={ih + 18} textAnchor="middle" className={css.tick}>{xFormat(t)}</text>)}
              <text x={iw} y={ih + 38} textAnchor="end" className={css.axisTitle}>{xTitle}</text>
              {[...points].sort((a, b) => b.size - a.size).map((p) => {
                const on = p.id === selected || p.id === hover;
                return (
                  <circle key={p.id} cx={x(p.x)} cy={y(p.y)} r={r(p.size)} fill={on ? "var(--select-line)" : p.color} fillOpacity={on ? 0.95 : 0.22}
                    stroke={on ? "var(--ink)" : p.color} strokeWidth={on ? 1.5 : 1} className={css.pointer} tabIndex={0} role="button"
                    aria-label={tooltip(p.id).title} aria-pressed={p.id === selected}
                    onPointerEnter={() => set(p.id)} onPointerLeave={() => set(null)}
                    onClick={() => onSelect(selected === p.id ? null : p.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(selected === p.id ? null : p.id); } }} />
                );
              })}
            </g>
          ),
          html: tip && hp ? <Tooltip x={left + x(hp.x)} y={top + y(hp.y) - 10} frameWidth={w} title={tip.title} rows={tip.rows} /> : null,
        };
      }}
    </Frame>
  );
}
