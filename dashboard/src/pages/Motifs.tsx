import { useMemo, useState } from "react";
import { scaleLinear, scaleSqrt } from "d3-scale";
import { max } from "d3-array";
import { rows, useData, type Motifs as MotifsT, type Selection } from "../data";
import { Card, Loading, Segmented, Stat, SyntheticBanner, useWidth } from "../components/ui";
import { MotifLandscape, type MotifProfile } from "../three/MotifLandscape";
import { apy, int, pct } from "../format";

export default function Motifs() {
  const mode = "dark" as const; // the 3D instruments always sit on deep water
  const mo = useData<MotifsT>("motifs.json");
  const sel = useData<Selection>("selection.json");
  const [series, setSeries] = useState<"apy" | "tvl">("apy");
  const [pick, setPick] = useState<number | null>(null);
  const profile = useMemo(() => rows<MotifProfile>(mo?.profile), [mo]);
  if (mo === undefined) return <Loading h={420} />;
  if (!mo || !profile.length) return <Card><div className="empty">No motifs exported.</div></Card>;
  const ho = mo.info?.ho;
  const p = profile.find((x) => x.motif_id === pick);
  return (
    <>
      <SyntheticBanner />
      <div className="card fade-in" style={{ color: "var(--ink-2)", padding: "16px 20px" }}>
        A <b>motif</b> is a recurring shape of a pool's last 30 days: daily log APY and daily change in log TVL, each standardised within the
        window, clustered with <b>e-means</b> (faiss). The holdout codebook was fitted only on windows ending before 1 Jan 2025, and each motif
        is described by what followed it on training rows only.
      </div>
      <div className="grid g4">
        <Card><Stat label="Motifs" value={profile.length} foot={ho ? `${int(ho.fit_rows)} windows fitted` : undefined} /></Card>
        <Card><Stat label="Algorithm" value={ho?.algorithm.startsWith("e-means") ? "e-means" : ho?.algorithm ?? "?"} foot={ho ? `${ho.fit_seconds}s to fit` : undefined} /></Card>
        <Card><Stat label="Kept in the model?" value={sel ? (sel.motifs_kept ? "Yes" : "No") : "–"} foot="decided by the 2024 ablation" /></Card>
        <Card><Stat label="e-means vs Lloyd k-means" value={mo.benchmark ? `${mo.benchmark.e_means.seconds}s vs ${mo.benchmark.lloyd_25_iter.seconds}s` : "–"}
          foot={mo.benchmark ? `held-out MSE ${mo.benchmark.e_means.test_mse.toFixed(2)} vs ${mo.benchmark.lloyd_25_iter.test_mse.toFixed(2)}` : "benchmark not run for this source"} /></Card>
      </div>
      <div className="grid g-main">
        <Card flush title="The motif landscape" sub="Each ribbon is one motif's 30-day shape; front to back = how often a collapse followed it. Hover or click a ribbon."
          right={<Segmented options={["apy", "tvl"] as const} value={series} onChange={setSeries} format={(s) => (s === "apy" ? "APY shape" : "TVL change")} />}
          source={["data/work/<source>/motif_centroids_ho.npy", "motif_profile_ho.csv"]}>
          <div style={{ padding: "0 14px" }}>
            <div className="stage" style={{ height: 520 }}>
              <MotifLandscape centroids={mo.centroids} profile={profile} mode={mode} series={series} selected={pick} onSelect={setPick} />
              <div className="stage-legend"><span><span className="dotk" style={{ background: "#557285" }} />Rarely followed by a collapse</span>
                <span><span className="dotk" style={{ background: "#e66767" }} />Often</span><span><span className="dotk" style={{ background: "var(--d-B)" }} />Selected</span></div>
              <div className="stage-hint">Drag to turn, click a ribbon to select it</div>
            </div>
          </div>
        </Card>
        <Card title="What followed each motif" sub="Training rows only. Size shows pool-months; click a dot to select a motif." source={["motif_profile_ho.csv"]}>
          <Scatter profile={profile} pick={pick} onPick={setPick} />
          {p ? (
            <div className="grid g3" style={{ gap: 12, marginTop: 14 }}>
              <Stat label={`Motif #${p.motif_id}, collapsed`} value={pct(p.collapse_rate, 1)} />
              <Stat label="Median realised APY" value={apy(p.median_yield)} />
              <Stat label="Pool-months" value={int(p.rows)} />
            </div>
          ) : <div className="card-sub" style={{ marginTop: 12 }}>Pick a motif to see its numbers.</div>}
        </Card>
      </div>
    </>
  );
}

function Scatter({ profile, pick, onPick }: { profile: MotifProfile[]; pick: number | null; onPick: (i: number | null) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<MotifProfile | null>(null);
  const h = 330, m = { t: 14, r: 18, b: 40, l: 46 };
  const iw = Math.max(10, w - m.l - m.r), ih = h - m.t - m.b;
  const x = scaleLinear().domain([0, (max(profile, (p) => p.median_yield) ?? 1) * 1.05]).nice().range([0, iw]);
  const ymax = (max(profile, (p) => p.collapse_rate) ?? 1) * 1.08;
  const y = scaleLinear().domain([-ymax * 0.06, ymax]).range([ih, 0]);
  const r = scaleSqrt().domain([0, max(profile, (p) => p.rows) ?? 1]).range([2, 16]);
  return (
    <div className="chart" ref={ref} style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h}>
          <g transform={`translate(${m.l},${m.t})`}>
            {y.ticks(5).filter((t) => t >= 0).map((t) => <g key={t} className="tick" transform={`translate(0,${y(t)})`}><line x2={iw} /><text x={-10} dy="0.32em" textAnchor="end">{pct(t)}</text></g>)}
            {x.ticks(5).map((t) => <text key={t} x={x(t)} y={ih + 20} textAnchor="middle">{t}%</text>)}
            <text x={iw / 2} y={ih + 36} textAnchor="middle">median realised APY that followed</text>
            {[...profile].sort((a, b) => b.rows - a.rows).map((p) => (
              <circle key={p.motif_id} cx={x(p.median_yield)} cy={y(p.collapse_rate)} r={r(p.rows)}
                fill={p.motif_id === pick ? "var(--s-B)" : "var(--down)"} fillOpacity={p.motif_id === pick ? 0.95 : 0.35}
                stroke={p.motif_id === pick ? "var(--paper)" : "var(--down)"} strokeWidth={p.motif_id === pick ? 2 : 1}
                style={{ cursor: "pointer" }} onPointerEnter={() => setHover(p)} onPointerLeave={() => setHover(null)}
                onClick={() => onPick(pick === p.motif_id ? null : p.motif_id)} />
            ))}
          </g>
        </svg>
      )}
      {hover && (
        <div className="tooltip" style={{ left: m.l + x(hover.median_yield), top: m.t + y(hover.collapse_rate) - r(hover.rows) }}>
          <div className="tt-title">Motif #{hover.motif_id}</div>
          <div className="tt-row"><span>Collapsed</span><b>{pct(hover.collapse_rate, 1)}</b></div>
          <div className="tt-row"><span>Median APY</span><b>{apy(hover.median_yield)}</b></div>
          <div className="tt-row"><span>Pool-months</span><b>{int(hover.rows)}</b></div>
        </div>
      )}
    </div>
  );
}
