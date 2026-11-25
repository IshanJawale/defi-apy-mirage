import { scaleBand, scaleLinear, scaleUtc } from "d3-scale";
import { line } from "d3-shape";
import { css, Frame, LineKey } from "../../charts/core";
import { day, int } from "../../domain/format";

/** A small labelled line: the start, the end and the high, so the shape and its scale both read. */
export function MiniLine({ values, color, fmt, label }: { values: number[]; color: string; fmt: (v: number) => string; label: string }) {
  const h = 96, lo = Math.min(...values), hi = Math.max(...values), last = values[values.length - 1];
  const y = scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).range([h - 10, 10]);
  return (
    <Frame height={h} label={`${label}: from ${fmt(values[0])} to ${fmt(last)}, high ${fmt(hi)}`}>
      {(w) => {
        const x = scaleLinear().domain([0, values.length - 1]).range([4, Math.max(40, w - 96)]);
        return {
          svg: (
            <g>
              <line x1={4} x2={x(values.length - 1)} y1={h - 2} y2={h - 2} className={css.domain} />
              <path d={line<number>().x((_, i) => x(i)).y((v) => y(v))(values) ?? ""} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
              <circle cx={x(values.length - 1)} cy={y(last)} r={3.5} fill={color} className={css.halo} />
              <text x={x(values.length - 1) + 10} y={y(last)} dy="0.32em" className={css.valueLabel}>{fmt(last)}</text>
              {Math.abs(y(hi) - y(last)) > 16 && <text x={x(values.length - 1) + 10} y={y(hi)} dy="0.32em" className={css.muted}>high {fmt(hi)}</text>}
            </g>
          ),
        };
      }}
    </Frame>
  );
}

/** The 60 numbers the model sees (bars) against the centre of the nearest motif (line), each half on its own band. */
export function VectorBars({ vector, centroid }: { vector: number[]; centroid: number[] }) {
  const h = 250, n = vector.length, top = 8, bottom = 34;
  const m = Math.max(2.5, ...vector.map(Math.abs), ...centroid.map(Math.abs));
  const y = scaleLinear().domain([-m, m]).range([h - bottom, top]);
  return (
    <div className={css.container}>
      <div className={css.legend}>
        <span className={css.legendItem}><svg width="12" height="10" aria-hidden><rect width="12" height="10" fill="var(--s-B)" /></svg>APY half of this window</span>
        <span className={css.legendItem}><svg width="12" height="10" aria-hidden><rect width="12" height="10" fill="var(--ink-3)" /></svg>TVL-change half</span>
        <span className={css.legendItem}><LineKey color="var(--ink)" />Nearest motif's centre</span>
      </div>
      <Frame height={h} label="The 60 numbers of this window and the centre of its nearest motif">
        {(w) => {
          const x = scaleBand<number>().domain(vector.map((_, i) => i)).range([0, w]).paddingInner(0.28);
          const cl = line<number>().x((_, i) => x(i)! + x.bandwidth() / 2).y((v) => y(v));
          return {
            svg: (
              <g>
                {[-2, 0, 2].filter((v) => Math.abs(v) <= m).map((v) => (
                  <g key={v}><line x2={w} y1={y(v)} y2={y(v)} className={v === 0 ? css.base : css.grid} />
                    <text x={0} y={y(v) - 4} className={css.tick}>{v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v)}σ`}</text></g>
                ))}
                {vector.map((v, i) => (
                  <rect key={i} x={x(i)} width={x.bandwidth()} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(v) - y(0)))}
                    fill={i < n / 2 ? "var(--s-B)" : "var(--ink-3)"} fillOpacity={0.85} />
                ))}
                <path d={cl(centroid.slice(0, n / 2)) ?? ""} fill="none" stroke="var(--ink)" strokeWidth={1.75} />
                <path d={cl(centroid.slice(n / 2)) ?? ""} transform={`translate(${x(n / 2)! - x(0)!},0)`} fill="none" stroke="var(--ink)" strokeWidth={1.75} />
                <line x1={x(n / 2)! - 2} x2={x(n / 2)! - 2} y1={top} y2={h - bottom + 6} className={css.domain} />
                <text x={0} y={h - 10} className={css.axisTitle}>30 days of APY →</text>
                <text x={x(n / 2)} y={h - 10} className={css.axisTitle}>30 daily changes in TVL →</text>
              </g>
            ),
          };
        }}
      </Frame>
    </div>
  );
}

/** Which windows trained which set of shapes, and which months each set was used on. */
export function Timeline({ holdoutStart, validationStart, first, last, rowsVal, rowsHo }: {
  holdoutStart: string; validationStart: string; first: string; last: string; rowsVal?: number; rowsHo?: number;
}) {
  const D = (s: string) => new Date(`${s}T00:00:00Z`);
  const h = 190;
  return (
    <Frame height={h} label="Which windows trained which set of shapes, and which months each set was used on">
      {(w) => {
        const x = scaleUtc().domain([D(first), D(last)]).range([0, w]);
        const narrow = w < 560;
        const bar = (from: string, to: string, yy: number, fill: string, ink: string, text: string, sub?: string) => (
          <g>
            <rect x={x(D(from))} y={yy} width={Math.max(2, x(D(to)) - x(D(from)))} height={26} fill={fill} />
            <text x={x(D(from)) + 8} y={yy + 17} fill={ink} className={css.valueLabel}>{text}</text>
            {sub && !narrow && <text x={x(D(to)) + 8} y={yy + 17} className={css.muted}>{sub}</text>}
          </g>
        );
        return {
          svg: (
            <g>
              {bar(first, validationStart, 0, "var(--bg-recessed)", "var(--ink)", narrow ? "Shapes for 2024" : "Shapes for 2024 learned here", rowsVal ? `${int(rowsVal)} windows` : undefined)}
              {bar(first, holdoutStart, 36, "var(--rule)", "var(--ink)", narrow ? "Shapes for holdout" : "Shapes for the holdout learned here", rowsHo ? `${int(rowsHo)} windows` : undefined)}
              {bar(validationStart, holdoutStart, 82, "var(--ink)", "var(--window)", "Choices made: 2024")}
              {bar(holdoutStart, last, 82, "var(--pink)", "var(--graphite)", "Holdout, scored once")}
              {x.ticks(narrow ? 3 : 6).map((t) => <text key={+t} x={x(t)} y={136} textAnchor="middle" className={css.tick}>{t.getUTCFullYear()}</text>)}
              <line x1={x(D(holdoutStart))} x2={x(D(holdoutStart))} y1={0} y2={118} stroke="var(--ink)" strokeWidth={1.5} />
              <text x={Math.min(w - 4, Math.max(4, x(D(holdoutStart))))} y={166} textAnchor={x(D(holdoutStart)) > w * 0.6 ? "end" : "middle"} className={css.endLabel}>
                {day(holdoutStart)}: no data after this line reaches the shapes
              </text>
            </g>
          ),
        };
      }}
    </Frame>
  );
}
