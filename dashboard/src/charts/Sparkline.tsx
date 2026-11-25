import { scaleLinear } from "d3-scale";
import { line } from "d3-shape";

/** A word-sized line: shape of the series only, the last value marked. Context comes from the table around it. */
export function Sparkline({ values, color, dash, width = 120, height = 28, label }: {
  values: number[]; color: string; dash?: string; width?: number; height?: number; label: string;
}) {
  if (values.length < 2) return null;
  const x = scaleLinear().domain([0, values.length - 1]).range([3, width - 3]);
  const y = scaleLinear().domain([Math.min(...values), Math.max(...values)]).range([height - 4, 4]);
  const pts = values.map((v, i) => [x(i), y(v)] as [number, number]);
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} role="img" aria-label={label} style={{ display: "block" }}>
      <path d={line()(pts) ?? ""} fill="none" stroke={color} strokeWidth={1.75} strokeDasharray={dash} strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2.75} fill={color} />
    </svg>
  );
}
