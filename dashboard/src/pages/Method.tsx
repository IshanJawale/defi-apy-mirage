import { useMemo, useState } from "react";
import { scaleBand, scaleLinear, scaleSqrt, scaleUtc } from "d3-scale";
import { line } from "d3-shape";
import { max } from "d3-array";
import { rows, useApp, useData, usePools, type Index, type Motifs, type Selection } from "../data";
import { Card, Loading, Segmented, SyntheticBanner, useWidth } from "../components/ui";
import { CatChart } from "../charts/CatChart";
import { MotifLandscape, type MotifProfile } from "../three/MotifLandscape";
import { apy, day, int, month, num, pct, usd } from "../format";

type Example = { pool_id: string; date: string; window_days: number; apy_pct: number[]; tvl_usd: number[]; vector: number[];
  motif_id: number; distance: number };
type MotifsX = Motifs & { example?: Example | null };
type Cfg = { motifs: { k: number; nepochs: number; window_days: number; stride_days: number; max_fit_rows: number; seed: number } };

const STEPS: [string, string, string][] = [
  ["Fetch", "Every pool's daily history from DefiLlama's free yields API, rate-limited and resumable.", "picker/fetch.py"],
  ["Freeze", "The raw files become two Parquet files with row counts and SHA-256 hashes, so every rerun starts from the same bytes.", "picker/freeze.py"],
  ["Build the panel", "One row per pool and month: features from the days before the 1st, outcomes from the 30 days after.", "picker/panel.py"],
  ["Find motifs", "Each pool's last 30 days is matched to one of 64 recurring shapes, found with e-means.", "picker/motifs.py"],
  ["Fit the model", "LightGBM predicts realised yield and the chance of collapse; the score is yield minus λ times that chance.", "picker/model.py"],
  ["Choose on 2024", "Hyperparameters, λ and whether to keep the motifs are chosen on the 12 months of 2024, with purged folds.", "picker/evaluate.py"],
  ["Lock", "The config, the choices, the data hashes and the code hashes are written down before the holdout is touched.", "locks/frozen.lock.json"],
  ["Score the holdout once", "January 2025 to October 2026, with the locked choices, plus two sensitivity runs beside it.", "reports/metrics.json"],
];

export default function Method() {
  const idx = useData<Index & { config?: Cfg }>("index.json");
  const mo = useData<MotifsX>("motifs.json");
  const sel = useData<Selection>("selection.json");
  const pools = usePools();
  if (idx === undefined || mo === undefined || sel === undefined || !pools) return <Loading h={480} />;
  const c = idx?.config?.motifs;
  const ex = mo?.example ?? null;
  const pool = ex ? pools.find((p) => p.pool_id === ex.pool_id) : null;
  const ho = mo?.info?.ho, va = mo?.info?.val;
  const bench = mo?.benchmark ?? null;

  return (
    <>
      <SyntheticBanner />
      <section>
        <h1 className="fig xl" style={{ margin: "0 0 14px" }}>How it works</h1>
        <p className="prose" style={{ fontSize: 17, margin: 0 }}>
          Eight steps turn a public API into one result that was scored exactly once. Most of them are bookkeeping that stops the
          future leaking into the past. The unusual one is step 4: describing the <i>shape</i> of a pool's recent history.
        </p>
      </section>

      <ol className="steps">
        {STEPS.map(([t, d, f]) => (
          <li key={t}><h4>{t}</h4><p>{d} <code>{f}</code></p></li>
        ))}
      </ol>

      {ex && mo && (
        <Card level={2} title="Step 4, up close: a pool's month as 60 numbers"
          sub={`${pool?.symbol ?? "?"} on ${pool?.project}, ${pool?.chain}: the ${ex.window_days} days before 1 ${month(ex.date)}. Only days before the decision date are used.`}
          source={["data/frozen/pool_daily.parquet through picker.motifs", "data/work/frozen/motif_centroids_ho.npy"]}>
          <div className="grid g2" style={{ gap: 56 }}>
            <div>
              <div className="label">What the pool did: headline APY</div>
              <MiniLine values={ex.apy_pct} color="var(--s-B)" fmt={(v) => apy(v, 0)} />
              <div className="label" style={{ marginTop: 18 }}>and TVL</div>
              <MiniLine values={ex.tvl_usd} color="var(--ink)" fmt={(v) => usd(v)} />
            </div>
            <div>
              <div className="label">What the model sees: each half standardised, so only the shape is left</div>
              <VectorBars vector={ex.vector} centroid={mo.centroids[ex.motif_id]} />
              <p className="small" style={{ margin: "10px 0 0" }}>
                Bars: this window. Line: the centre of the nearest of the {c?.k ?? 64} shapes, motif #{ex.motif_id}, at distance {num(ex.distance, 2)}.
                The motif number and the distance become two features.
              </p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid g-main" style={{ gap: 56, alignItems: "start" }}>
        <Card level={2} title="Two sets of shapes, each learned only from the past"
          sub="The shapes used to choose on 2024 were learned before 2024; the shapes used on the holdout were learned before 2025. Their motif numbers are never mixed.">
          <Timeline holdoutStart={idx!.holdout_start} validationStart={idx!.validation_start} first={idx!.manifest.first_date}
            last={idx!.manifest.last_date} rowsVal={va?.fit_rows} rowsHo={ho?.fit_rows} />
        </Card>
        <Card level={2} title="Settings" source={["config/default.yaml"]}>
          <dl className="kv">
            <dt>Shapes (k)</dt><dd>{c?.k}</dd>
            <dt>Window</dt><dd>{c?.window_days} days</dd>
            <dt>Passes over the data</dt><dd>{c?.nepochs}</dd>
            <dt>Sampling</dt><dd>every {c?.stride_days}th day</dd>
            <dt>Row cap</dt><dd>{c ? int(c.max_fit_rows) : "–"}</dd>
            <dt>Seed</dt><dd>{c?.seed}</dd>
          </dl>
        </Card>
      </div>

      <div className="split">
        <div className="lede">
          <h2>Why e-means</h2>
          <p>Lloyd's k-means makes full passes over every vector, assigning each one and then recomputing the centres, usually for about 25 rounds.</p>
          <p>e-means works on small batches. It keeps a running average of each cluster's sum and count, revives clusters that go empty, and sets its own batch size and step from the size of the data, so there is nothing to tune.</p>
          <p className="small">We call <code>faiss.contrib.e_means.NumpyEmeans</code> with {c?.nepochs ?? 3} passes and seed {c?.seed ?? 1234}. If it were missing, the code would fall back to Lloyd's algorithm and record that. This run used: {ho?.algorithm ?? "–"}.</p>
        </div>
        <div>
          {bench ? (
            <>
              <div className="label" style={{ marginBottom: 14 }}>Measured on the {int(bench.rows)} real windows</div>
              <CompareBars rows={[
                { label: "Time to fit", a: bench.e_means.seconds, b: bench.lloyd_25_iter.seconds, fmt: (v) => `${v.toFixed(2)} s` },
                { label: "Error on held-out windows (MSE)", a: bench.e_means.test_mse, b: bench.lloyd_25_iter.test_mse, fmt: (v) => v.toFixed(2) },
              ]} aLabel={`e-means, ${bench.e_means.epochs} passes`} bLabel="Lloyd, 25 rounds" />
              <p className="prose" style={{ fontSize: 15, marginTop: 18 }}>
                e-means took {num(bench.e_means.seconds / bench.lloyd_25_iter.seconds * 100, 0)}% of Lloyd's time, with
                {bench.e_means.test_mse > bench.lloyd_25_iter.test_mse ? " a slightly higher" : " no higher"} error. At this size that saves
                {" "}{num(Math.abs(bench.lloyd_25_iter.seconds - bench.e_means.seconds), 2)} seconds, so the case for motifs rests on whether they improve the picks.
              </p>
              <div className="source">From data/work/frozen/motif_benchmark.json</div>
            </>
          ) : <p className="small">The speed check was run on the real data only.</p>}
        </div>
      </div>

      {mo?.profile && <Landscape mo={mo} />}
      {sel && <Ablation sel={sel} />}
      {sel && <Selection sel={sel} />}

      <Card level={2} title="What the tests guarantee" source={["tests/", "picker/evaluate.py"]}>
        <div className="trio">
          {[
            ["No look-ahead in features", "Scrambling or deleting every data point on or after a decision date leaves every feature bit-identical."],
            ["No look-ahead in shapes", "Scrambling all data from 1 Jan 2025 leaves the holdout shapes' training windows unchanged; changing data before it does change them."],
            ["Purged folds", "No 2025–26 date reaches training or validation, and every training window closes before its fold begins."],
            ["Only allowed inputs", "Any model input outside the feature allow-list is refused; as-of-today snapshot fields never reach a feature."],
            ["Fixed file layouts", "Each data file must match its contract: no missing or extra column, wrong type or duplicate key."],
            ["A one-time holdout", "The holdout refuses to run without the lock, or if the lock, config or data changed; it lists any code changed since."],
          ].map(([t, d]) => <div key={t}><div style={{ fontWeight: 650 }}>{t}</div><p>{d}</p></div>)}
        </div>
      </Card>
    </>
  );
}

/* --------------------------------------------------------------------------------------------- the shape landscape */
function Landscape({ mo }: { mo: MotifsX }) {
  const { mode } = useApp();
  const profile = useMemo(() => rows<MotifProfile>(mo.profile), [mo]);
  const [series, setSeries] = useState<"apy" | "tvl">("apy");
  const [pick, setPick] = useState<number | null>(null);
  const p = profile.find((x) => x.motif_id === pick);
  return (
    <Card level={2} title="All 64 shapes, and what followed each"
      sub="Each line is one shape. Front to back runs from the shapes most often followed by a collapse to the least. Hover or click a line; the chart on the right is the same 64 shapes, by what followed them on training months only."
      right={<Segmented label="Show" options={["apy", "tvl"] as const} value={series} onChange={setSeries} format={(s) => (s === "apy" ? "APY shape" : "TVL change")} />}
      source={["data/work/frozen/motif_centroids_ho.npy", "data/work/frozen/motif_profile_ho.csv"]}>
      <div className="grid g-main" style={{ gap: 40, alignItems: "start" }}>
        <div className="stage" style={{ height: 500 }}>
          <MotifLandscape centroids={mo.centroids} profile={profile} mode={mode} series={series} selected={pick} onSelect={setPick} />
          <div className="stage-legend"><span><span className="dotk" style={{ background: "var(--pt-none)" }} />Rarely followed by a collapse</span>
            <span><span className="dotk" style={{ background: "var(--pt-bad)" }} />Often</span><span><span className="dotk" style={{ background: "var(--s-B)" }} />Selected</span></div>
          <div className="stage-hint">Drag to turn. Click a line.</div>
        </div>
        <div>
          <Scatter profile={profile} pick={pick} onPick={setPick} />
          <div style={{ marginTop: 16, minHeight: 64 }}>
            {p ? <div className="trio" style={{ gap: 16 }}>
              <div><div className="label">Shape #{p.motif_id}, collapsed</div><div className="fig s" style={{ marginTop: 6 }}>{pct(p.collapse_rate, 1)}</div></div>
              <div><div className="label">Median paid</div><div className="fig s" style={{ marginTop: 6 }}>{apy(p.median_yield)}</div></div>
              <div><div className="label">Pool-months</div><div className="fig s" style={{ marginTop: 6 }}>{int(p.rows)}</div></div>
            </div> : <p className="small">Pick a shape to see its numbers.</p>}
          </div>
        </div>
      </div>
    </Card>
  );
}

function Scatter({ profile, pick, onPick }: { profile: MotifProfile[]; pick: number | null; onPick: (i: number | null) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 330, m = { t: 10, r: 10, b: 42, l: 44 };
  const iw = Math.max(10, w - m.l - m.r), ih = h - m.t - m.b;
  const x = scaleLinear().domain([0, (max(profile, (p) => p.median_yield) ?? 1) * 1.05]).nice().range([0, iw]);
  const ymax = (max(profile, (p) => p.collapse_rate) ?? 1) * 1.08;
  const y = scaleLinear().domain([0, ymax]).nice().range([ih, 0]);
  const r = scaleSqrt().domain([0, max(profile, (p) => p.rows) ?? 1]).range([2, 14]);
  return (
    <div className="chart" ref={ref} style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label="Each shape by the share collapsed and the median yield that followed">
          <g transform={`translate(${m.l},${m.t})`}>
            {y.ticks(4).map((t) => <g key={t}><line x2={iw} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--ink)" : "var(--hair-soft)"} />
              <text x={-8} y={y(t)} dy="0.32em" textAnchor="end">{pct(t)}</text></g>)}
            {x.ticks(4).map((t) => <text key={t} x={x(t)} y={ih + 18} textAnchor="middle">{t}%</text>)}
            <text x={iw} y={ih + 36} textAnchor="end">median paid after the shape</text>
            <text x={0} y={-2} style={{ fontSize: 11 }}>collapsed</text>
            {[...profile].sort((a, b) => b.rows - a.rows).map((p) => (
              <circle key={p.motif_id} cx={x(p.median_yield)} cy={y(p.collapse_rate)} r={r(p.rows)} style={{ cursor: "pointer" }}
                fill={p.motif_id === pick ? "var(--s-B)" : "var(--ink)"} fillOpacity={p.motif_id === pick ? 1 : 0.14}
                stroke={p.motif_id === pick ? "var(--fog)" : "var(--ink)"} strokeOpacity={p.motif_id === pick ? 1 : 0.5} strokeWidth={1}
                onClick={() => onPick(pick === p.motif_id ? null : p.motif_id)}><title>{`Shape #${p.motif_id}: ${pct(p.collapse_rate, 1)} collapsed, median ${apy(p.median_yield)}`}</title></circle>
            ))}
          </g>
        </svg>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- ablation and selection */
function Ablation({ sel }: { sel: Selection }) {
  const at = (fs: string) => {
    const e = sel.feature_sets[fs];
    if (!e) return null;
    return { ...Object.entries(e.lambda_table).find(([l]) => +l === e.lambda)![1], lambda: e.lambda };
  };
  const w = at("with_motifs"), wo = at("without_motifs");
  if (!w || !wo) return null;
  const n = (p: number) => Math.round(p * 360);
  return (
    <div className="split">
      <div className="lede">
        <h2>Did the shapes help? {sel.motifs_kept ? "Yes, narrowly." : "No."}</h2>
        <p>The rule was fixed before looking: keep the shape features only if the model with them makes more good picks on 2024.</p>
        <p>They {sel.motifs_kept ? "won" : "lost"} by {Math.abs(n(w.precision_at_k) - n(wo.precision_at_k))} good picks out of 360. That is close to the one-pick
          difference that moving to a different computer produced, so it is not a strong preference either way. {sel.motifs_kept ? "They stay in." : "They were left out of the final model."}</p>
      </div>
      <table className="table">
        <thead><tr><th>2024 validation, top 30</th><th className="r">Good picks</th><th className="r">Paid</th><th className="r">Collapsed</th></tr></thead>
        <tbody>
          {([["With the shape features", w], ["Without them", wo]] as const).map(([name, r]) => (
            <tr key={name}><td style={{ fontWeight: 600 }}>{name}</td><td className="r">{n(r.precision_at_k)} of 360</td>
              <td className="r">{apy(r.mean_yield)}</td><td className="r">{pct(r.collapse_share, 1)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Selection({ sel }: { sel: Selection }) {
  const ch = sel.feature_sets[sel.chosen_feature_set];
  const grid = Object.keys(ch.lambda_table).map(Number).sort((a, b) => a - b);
  const at = (t: Record<string, { precision_at_k: number }>, l: number) => Object.entries(t).find(([k]) => +k === l)?.[1].precision_at_k ?? null;
  return (
    <Card level={2} title="How λ and the trees were chosen"
      sub={`On the four quarters of 2024, each trained only on months whose 30-day outcome had closed before the quarter began. λ = ${ch.lambda} was locked because it made the most good picks.`}
      source={["reports/selection.json"]}>
      <div className="grid g2" style={{ gap: 56, alignItems: "start" }}>
        <div>
          <div className="label">Good picks on 2024 (Precision@30), by λ</div>
          <CatChart xs={grid} xLabel="λ" highlight={ch.lambda} yFormat={(v) => `${(v * 100).toFixed(1)}%`} height={280}
            series={[
              ...Object.entries(sel.feature_sets).map(([name, fs]) => ({ key: name, label: name.replace("_", " "),
                color: name === sel.chosen_feature_set ? "var(--s-B)" : "var(--dim)", values: grid.map((l) => at(fs.lambda_table, l)) })),
              { key: "lin", label: "linear", color: "var(--ink)", values: grid.map((l) => at(sel.linear.lambda_table, l)) },
            ]} />
          <p className="small">Blue: the chosen feature set. Grey: the other. Black: the simpler linear model.</p>
        </div>
        <div>
          <table className="table">
            <thead><tr><th>Trees chosen</th><th className="r">Leaves</th><th className="r">Min. rows per leaf</th><th className="r">Score</th></tr></thead>
            <tbody>
              {Object.entries(sel.feature_sets).flatMap(([name, fs]) => [
                <tr key={name + "r"}><td>{name.replace("_", " ")}, yield</td><td className="r">{fs.regressor.num_leaves}</td><td className="r">{fs.regressor.min_data_in_leaf}</td><td className="r">ρ {fs.regressor.spearman.toFixed(3)}</td></tr>,
                <tr key={name + "c"}><td>{name.replace("_", " ")}, collapse</td><td className="r">{fs.classifier.num_leaves}</td><td className="r">{fs.classifier.min_data_in_leaf}</td><td className="r">log loss {fs.classifier.log_loss.toFixed(3)}</td></tr>,
              ])}
            </tbody>
          </table>
          <table className="table" style={{ marginTop: 28 }}>
            <thead><tr><th>Trained on windows closed before</th><th>Then tested on</th></tr></thead>
            <tbody>{sel.folds.map((f) => <tr key={f.train_before}><td>{month(f.train_before)}</td><td>{f.months.map((x) => month(x).split(" ")[0]).join(", ")} {month(f.months[0]).split(" ")[1]}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}

/* --------------------------------------------------------------------------------------------- small figures */
function MiniLine({ values, color, fmt }: { values: number[]; color: string; fmt: (v: number) => string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 90, lo = Math.min(...values), hi = Math.max(...values);
  const x = scaleLinear().domain([0, values.length - 1]).range([2, Math.max(10, w - 80)]);
  const y = scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).range([h - 8, 8]);
  const last = values[values.length - 1];
  return (
    <div ref={ref} className="chart" style={{ height: h, marginTop: 6 }}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`From ${fmt(values[0])} to ${fmt(last)}`}>
          <path d={line<number>().x((_, i) => x(i)).y((v) => y(v))(values) ?? ""} fill="none" stroke={color} strokeWidth={2} />
          <circle cx={x(values.length - 1)} cy={y(last)} r={3} fill={color} />
          <text x={x(values.length - 1) + 10} y={y(last)} dy="0.32em" style={{ fill: "var(--ink)", fontWeight: 600 }}>{fmt(last)}</text>
          {Math.abs(y(hi) - y(last)) > 16 && <text x={x(values.length - 1) + 10} y={y(hi)} dy="0.32em">high {fmt(hi)}</text>}
        </svg>
      )}
    </div>
  );
}

function VectorBars({ vector, centroid }: { vector: number[]; centroid: number[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 230, n = vector.length;
  const x = scaleBand<number>().domain(vector.map((_, i) => i)).range([0, w]).paddingInner(0.3);
  const m = Math.max(2.5, ...vector.map(Math.abs), ...centroid.map(Math.abs));
  const y = scaleLinear().domain([-m, m]).range([h - 22, 6]);
  const cl = line<number>().x((_, i) => x(i)! + x.bandwidth() / 2).y((v) => y(v));
  return (
    <div ref={ref} className="chart" style={{ height: h, marginTop: 10 }}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label="The 60 numbers of this window and the centre of its nearest shape">
          <line x1={0} x2={w} y1={y(0)} y2={y(0)} stroke="var(--ink)" />
          {vector.map((v, i) => (
            <rect key={i} x={x(i)} width={x.bandwidth()} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(v) - y(0)))}
              fill={i < n / 2 ? "var(--s-B)" : "#9a9a9a"} />
          ))}
          <path d={cl(centroid.slice(0, n / 2)) ?? ""} fill="none" stroke="var(--ink)" strokeWidth={1.8} />
          <path d={cl(centroid.slice(n / 2)) ?? ""} transform={`translate(${x(n / 2)! - x(0)!},0)`} fill="none" stroke="var(--ink)" strokeWidth={1.8} />
          <text x={0} y={h - 4}>30 days of APY</text>
          <text x={x(n / 2)} y={h - 4}>30 daily changes in TVL</text>
        </svg>
      )}
    </div>
  );
}

function Timeline({ holdoutStart, validationStart, first, last, rowsVal, rowsHo }: {
  holdoutStart: string; validationStart: string; first: string; last: string; rowsVal?: number; rowsHo?: number;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const D = (s: string) => new Date(s + "T00:00:00Z");
  const x = scaleUtc().domain([D(first), D(last)]).range([0, Math.max(10, w)]);
  const h = 176;
  const bar = (from: string, to: string, yy: number, fill: string, ink: string, text: string, sub?: string) => (
    <g>
      <rect x={x(D(from))} y={yy} width={Math.max(2, x(D(to)) - x(D(from)))} height={24} fill={fill} />
      <text x={x(D(from)) + 8} y={yy + 16} style={{ fill: ink, fontWeight: 600, fontSize: 12.5 }}>{text}</text>
      {sub && <text x={x(D(to)) + 8} y={yy + 16} style={{ fontSize: 12.5 }}>{sub}</text>}
    </g>
  );
  return (
    <div ref={ref} className="chart" style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label="Which windows trained which set of shapes, and which months each set was used on">
          {bar(first, validationStart, 0, "var(--t1)", "var(--ink)", "Shapes for 2024 learned here", rowsVal ? `${int(rowsVal)} windows` : undefined)}
          {bar(first, holdoutStart, 36, "var(--t2)", "var(--ink)", "Shapes for the holdout learned here", rowsHo ? `${int(rowsHo)} windows` : undefined)}
          {bar(validationStart, holdoutStart, 80, "var(--ink)", "var(--fog)", "Choices made: 2024")}
          {bar(holdoutStart, last, 80, "var(--s-B)", "#fff", "Holdout, scored once")}
          {x.ticks(6).map((t) => <text key={+t} x={x(t)} y={130} textAnchor="middle">{t.getUTCFullYear()}</text>)}
          <line x1={x(D(holdoutStart))} x2={x(D(holdoutStart))} y1={0} y2={112} stroke="var(--ink)" strokeWidth={1.5} />
          <text x={x(D(holdoutStart))} y={160} textAnchor="middle" style={{ fill: "var(--ink)", fontWeight: 600 }}>{day(holdoutStart)}: no data after this line reaches the shapes</text>
        </svg>
      )}
    </div>
  );
}

function CompareBars({ rows: rs, aLabel, bLabel }: { rows: { label: string; a: number; b: number; fmt: (v: number) => string }[]; aLabel: string; bLabel: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {rs.map((r) => {
        const top = Math.max(r.a, r.b);
        return (
          <div key={r.label}>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>{r.label}</div>
            {([[aLabel, r.a, "var(--s-B)"], [bLabel, r.b, "#9a9a9a"]] as const).map(([n, v, col]) => (
              <div key={n} style={{ display: "grid", gridTemplateColumns: "150px 1fr 70px", gap: 12, alignItems: "center", marginBottom: 6 }}>
                <div className="small">{n}</div>
                <div style={{ height: 14 }}><div style={{ width: `${(v / top) * 100}%`, height: "100%", background: col }} /></div>
                <div className="num" style={{ textAlign: "right", fontWeight: 600 }}>{r.fmt(v)}</div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
