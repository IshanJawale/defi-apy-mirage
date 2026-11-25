import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { line } from "d3-shape";
import { AxisY, css, dodge, Frame, labelWidth, T, Tooltip } from "../../charts/core";
import type { TSSeries } from "../../charts/TimeSeries";
import { apy, month, monthTick, pts } from "../../domain/format";

/** The main figure: realised APY of each list per month (top) and the paired B − A gap per month (bottom), on one
 *  shared month axis, so one crosshair reads both. The bottom panel carries the mean gap and its 95% interval. */
export function ResultChart({ months, series, gap, gapMean, ci, onScrub, label }: {
  months: string[]; series: TSSeries[]; gap: Record<string, number>; gapMean: number; ci: [number, number];
  onScrub: (i: number | null) => void; label: string;
}) {
  const [hi, setHi] = useState<number | null>(null);
  const set = (i: number | null) => { setHi(i); onScrub(i); };
  const topH = 340, gapH = 150, between = 46, head = 26, foot = T.xTickRow + 4;
  const height = head + topH + between + gapH + foot;
  const vals = series.flatMap((s) => s.points.map((p) => p.y).filter((v): v is number => v != null));
  const yT = scaleLinear().domain([0, Math.max(1, ...vals) * 1.04]).nice(5).range([topH, 0]);
  const gv = months.map((m) => gap[m]).filter((v): v is number => v != null);
  const yG = scaleLinear().domain([Math.min(0, ci[0], ...gv), Math.max(0, ci[1], ...gv)]).nice(4).range([gapH, 0]);
  const tT = yT.ticks(5), tG = yG.ticks(4);
  const fmtT = (v: number) => `${v}%`, fmtG = (v: number) => pts(v, 0);
  const left = labelWidth([...tT.map(fmtT), ...tG.map(fmtG)]) + T.tickGap + 4;
  const lookup = series.map((s) => s.points.map((p) => p.y));

  return (
    <div className={css.container}>
      <Frame height={height} label={label}>
        {(w) => {
          const showEnds = w >= 560;
          const ends = series.map((s, i) => ({ s, v: [...lookup[i]].reverse().find((v) => v != null) ?? null })).filter((e) => e.v != null) as { s: TSSeries; v: number }[];
          const right = showEnds ? labelWidth(ends.map((e) => `${e.s.label}  ${apy(e.v)}`)) + 20 : 10;
          const iw = Math.max(T.minPlot, w - left - right);
          const x = scaleBand<string>().domain(months).range([0, iw]).paddingInner(0.3).paddingOuter(0.15);
          const bw = x.bandwidth(), cx = (m: string) => x(m)! + bw / 2;
          const every = Math.max(1, Math.ceil(months.length / Math.max(2, Math.floor(iw / 64))));
          const endY = dodge(ends.map((e) => yT(e.v)), 17, 0, topH);
          const gy0 = head + topH + between;
          const move = (e: PointerEvent<SVGRectElement>) => {
            const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
            set(Math.max(0, Math.min(months.length - 1, Math.floor((px - x.paddingOuter() * x.step()) / x.step()))));
          };
          const key = (e: KeyboardEvent<SVGGElement>) => {
            if (e.key === "Escape") return set(null);
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            set(Math.max(0, Math.min(months.length - 1, (hi ?? (e.key === "ArrowLeft" ? months.length : -1)) + (e.key === "ArrowLeft" ? -1 : 1))));
          };
          const hm = hi != null ? months[hi] : null;
          const r = Math.min(3, bw / 2);
          const bar = (v: number, bx: number) => {
            const y0 = yG(0), y1 = yG(v), h = Math.abs(y1 - y0), rr = Math.min(r, h), sg = v >= 0 ? 1 : -1;
            return h < 1 ? `M${bx},${y0 - 0.5}h${bw}v1h${-bw}z` : `M${bx},${y0}V${y1 + sg * rr}Q${bx},${y1} ${bx + rr},${y1}H${bx + bw - rr}Q${bx + bw},${y1} ${bx + bw},${y1 + sg * rr}V${y0}Z`;
          };
          return {
            svg: (
              <g transform={`translate(${left},0)`} tabIndex={0} onKeyDown={key} onBlur={() => set(null)}
                aria-label={`${label}. Use the arrow keys to read each month.`}>
                {hm && <rect x={x(hm)! - (x.step() - bw) / 2} width={x.step()} y={head - 6} height={gy0 + gapH - head + 10} className={css.selectBand} />}
                {/* top: realised APY */}
                <g transform={`translate(0,${head})`}>
                  <AxisY y={yT} ticks={tT} width={iw} format={fmtT} title="Realised APY over the next 30 days" />
                  {[...series].reverse().map((s) => (
                    <path key={s.key} d={line<number | null>().defined((v) => v != null).x((_, i) => cx(months[i])).y((v) => yT(v as number))(lookup[series.indexOf(s)]) ?? ""}
                      fill="none" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dash} strokeLinejoin="round" strokeLinecap={s.dash ? "butt" : "round"} />
                  ))}
                  {showEnds && ends.map((e, j) => (
                    <g key={e.s.key} transform={`translate(${iw + 12},${endY[j]})`}>
                      <line x1={-10} x2={-4} y1={yT(e.v) - endY[j]} y2={0} stroke={e.s.color} />
                      <text dy="0.34em" className={css.endLabel}>{e.s.label}<tspan dx={6} className={css.endValue}>{apy(e.v)}</tspan></text>
                    </g>
                  ))}
                  {hi != null && series.map((s, i) => lookup[i][hi] != null &&
                    <circle key={s.key} cx={cx(months[hi])} cy={yT(lookup[i][hi] as number)} r={s.key === "B" ? 5 : 4} fill={s.color} className={css.halo} />)}
                </g>
                {/* bottom: the paired gap */}
                <g transform={`translate(0,${gy0})`}>
                  <AxisY y={yG} ticks={tG} width={iw} format={fmtG} title="B − A, APY points" />
                  <rect x={0} width={iw} y={yG(ci[1])} height={Math.max(1, yG(ci[0]) - yG(ci[1]))} fill="var(--s-B)" fillOpacity={0.12} />
                  {months.map((m, i) => gap[m] == null ? null : (
                    <path key={m} d={bar(gap[m], x(m)!)} fill={gap[m] >= 0 ? "var(--s-B)" : "var(--s-A)"} opacity={hi == null || hi === i ? 1 : 0.55} />
                  ))}
                  <line x2={iw} y1={yG(0)} y2={yG(0)} className={css.base} />
                  <line x2={iw} y1={yG(gapMean)} y2={yG(gapMean)} stroke="var(--s-B)" strokeWidth={1.5} strokeDasharray="5 3" />
                  {showEnds && <text x={iw + 12} y={yG(gapMean)} dy="0.34em" className={css.endLabel}>mean<tspan dx={6} className={css.endValue}>{pts(gapMean, 1)}</tspan></text>}
                  {showEnds && <text x={iw + 12} y={yG(gapMean) + 16} dy="0.34em" className={css.muted}>95% band</text>}
                  {months.map((m, i) => i % every === 0 &&
                    <text key={m} x={cx(m)} y={gapH + T.xTickRow - 2} textAnchor="middle" className={hm === m ? css.tickStrong : css.tick}>{monthTick(m)}</text>)}
                </g>
                {hm && <line x1={cx(hm)} x2={cx(hm)} y1={head} y2={gy0 + gapH} className={css.crosshair} strokeOpacity={0.5} />}
                <rect y={head} width={iw} height={gy0 + gapH - head} className={css.hit} onPointerMove={move} onPointerDown={move} onPointerLeave={() => set(null)} />
              </g>
            ),
            html: hm ? (
              <Tooltip x={left + cx(hm)} y={head + 8} frameWidth={w} title={month(hm)}
                rows={series.map((s, i) => ({ s, v: lookup[i][hi!] })).filter((r) => r.v != null).sort((a, b) => (b.v as number) - (a.v as number))
                  .map(({ s, v }) => ({ key: s.key, label: s.label, value: apy(v), color: s.color, dash: s.dash }))}
                note={gap[hm] != null ? <span className="tnum">B − A: <b>{pts(gap[hm], 2)}</b> points · {gap[hm] >= 0 ? "B ahead" : "A ahead"}</span> : undefined} />
            ) : null,
          };
        }}
      </Frame>
    </div>
  );
}
