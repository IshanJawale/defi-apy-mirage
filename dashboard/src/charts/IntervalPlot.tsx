import { scaleLinear } from "d3-scale";
import { css, Frame, labelWidth, T } from "./core";

export type IntervalRow = { key: string; label: string; mean: number; lo: number; hi: number; color: string; emphasis?: boolean };
export type IntervalGroup = { title: string; rows: IntervalRow[] };

/** A forest plot: one row per estimate, the dot at the mean and a bar across its 95% interval, a strong zero line.
 *  Each group (one gap) gets its own scale and axis: a sensitivity run can be orders of magnitude wider than the main
 *  result, and one shared scale would flatten every other interval to a dot. Labels left, values right; both size to content. */
export function IntervalPlot({ groups, format, tickFormat, label, axisTitle }: {
  groups: IntervalGroup[]; format: (v: number) => string; tickFormat?: (v: number) => string; label: string; axisTitle: string;
}) {
  const all = groups.flatMap((g) => g.rows);
  const rowH = 30, groupHead = 26, axisH = 30, groupGap = 22;
  const height = groups.reduce((h, g) => h + groupHead + g.rows.length * rowH + axisH + groupGap, 0) + 8;
  const valueText = (r: IntervalRow) => (r.lo === r.hi ? format(r.mean) : `${format(r.mean)}  [${format(r.lo)}, ${format(r.hi)}]`);
  const tf = tickFormat ?? format;
  return (
    <Frame height={height} label={label}>
      {(w) => {
        const narrow = w < 560;
        const left = narrow ? 0 : Math.min(240, labelWidth(all.map((r) => r.label)) + 16);
        const right = narrow ? 0 : labelWidth(all.map(valueText)) + 16;
        const iw = Math.max(T.minPlot, w - left - right);
        let yy = 0;
        const blocks = groups.map((g) => {
          const y0 = yy;
          yy += groupHead + g.rows.length * rowH + axisH + groupGap;
          const x = scaleLinear().domain([Math.min(0, ...g.rows.map((r) => r.lo)), Math.max(0, ...g.rows.map((r) => r.hi))]).nice().range([0, iw]);
          return { g, y0, x };
        });
        return {
          svg: (
            <g transform={`translate(${left},0)`}>
              {blocks.map(({ g, y0, x }) => {
                const plotH = g.rows.length * rowH;
                const ticks = x.ticks(Math.max(3, Math.floor(iw / 90)));
                return (
                  <g key={g.title} transform={`translate(0,${y0})`}>
                    <text x={-left} y={16} className={css.endLabel}>{g.title}</text>
                    <g transform={`translate(0,${groupHead})`}>
                      {ticks.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={plotH} className={t === 0 ? css.base : css.grid} />)}
                      {ticks.map((t) => <text key={`l${t}`} x={x(t)} y={plotH + 16} textAnchor="middle" className={css.tick}>{tf(t)}</text>)}
                      {g.rows.map((r, i) => {
                        const cy = i * rowH + rowH / 2, ly = narrow ? cy + 8 : cy;
                        return (
                          <g key={r.key}>
                            {narrow
                              ? <text x={0} y={cy - 4} className={css.muted}>{r.label} · {valueText(r)}</text>
                              : <text x={-12} y={cy} dy="0.32em" textAnchor="end" className={css.muted}>{r.label}</text>}
                            {r.hi > r.lo && <line x1={x(r.lo)} x2={x(r.hi)} y1={ly} y2={ly} stroke={r.color} strokeWidth={r.emphasis ? 3 : 2} strokeLinecap="round" />}
                            <circle cx={x(r.mean)} cy={ly} r={r.emphasis ? 6 : 4.5} fill={r.lo === r.hi ? "var(--window)" : r.color} stroke={r.color} strokeWidth={r.lo === r.hi ? 2 : 0}
                              className={r.lo === r.hi ? undefined : css.halo} />
                            {!narrow && <text x={iw + 12} y={cy} dy="0.32em" className={css.valueLabel}>{format(r.mean)}
                              {r.hi > r.lo && <tspan className={css.endValue} dx={6}>[{format(r.lo)}, {format(r.hi)}]</tspan>}</text>}
                          </g>
                        );
                      })}
                    </g>
                  </g>
                );
              })}
              <text x={iw} y={height - 4} textAnchor="end" className={css.axisTitle}>{axisTitle}</text>
            </g>
          ),
        };
      }}
    </Frame>
  );
}
