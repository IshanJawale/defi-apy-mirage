import { scaleBand, scaleLinear, scaleUtc } from "d3-scale";
import { line } from "d3-shape";
import { useData, usePools, type Index, type Motifs, type Selection } from "../data";
import { Card, Loading, SyntheticBanner, useWidth } from "../components/ui";
import { apy, day, int, month, num, pct, usd } from "../format";

type Example = { pool_id: string; date: string; window_days: number; apy_pct: number[]; tvl_usd: number[]; vector: number[];
  motif_id: number; distance: number };
type MotifsX = Motifs & { example?: Example | null };
type Cfg = { motifs: { k: number; nepochs: number; window_days: number; stride_days: number; max_fit_rows: number; seed: number } };

const STEPS: [string, string, string][] = [
  ["Fetch", "Every pool's daily history from DefiLlama's free yields API, rate-limited and resumable.", "picker/fetch.py"],
  ["Freeze", "Raw JSON compacted to Parquet with row counts and SHA-256 hashes, so every rerun starts from the same bytes.", "picker/freeze.py"],
  ["Panel", "One row per pool and month: features from days before the 1st, outcomes from the 30 days after.", "picker/panel.py"],
  ["Motifs", "Each pool's last 30 days clustered into 64 shapes with e-means; the shape becomes a feature.", "picker/motifs.py"],
  ["Model", "LightGBM predicts realised yield and collapse; the score is yield minus λ times collapse probability.", "picker/model.py"],
  ["Validate", "Hyperparameters, λ and the motif decision chosen on 2024 only, with purged quarterly folds.", "picker/evaluate.py"],
  ["Lock", "Config, choices, data hashes and code hashes written to a lock before the holdout is touched.", "locks/frozen.lock.json"],
  ["Holdout", "Jan 2025 to Oct 2026 scored once with the locked choices; sensitivity runs beside it.", "reports/metrics.json"],
];

export default function Method() {
  const idx = useData<Index & { config?: Cfg }>("index.json");
  const mo = useData<MotifsX>("motifs.json");
  const sel = useData<Selection>("selection.json");
  const pools = usePools();
  if (idx === undefined || mo === undefined || sel === undefined || !pools) return <Loading h={420} />;
  const c = idx?.config?.motifs;
  const ex = mo?.example ?? null;
  const pool = ex ? pools.find((p) => p.pool_id === ex.pool_id) : null;
  const ho = mo?.info?.ho, va = mo?.info?.val;
  const bench = mo?.benchmark ?? null;

  return (
    <>
      <SyntheticBanner />
      <div className="prose" style={{ marginBottom: 8 }}>
        <h2 style={{ fontFamily: "var(--display)", fontSize: 30, letterSpacing: "-0.03em", margin: "0 0 10px", color: "var(--ink)" }}>How it works</h2>
        <p>Eight steps turn a public API into one locked result. The interesting one is the motif step: it describes the <i>shape</i> of a
          pool's recent history, which means, standard deviations and slopes miss.</p>
      </div>

      <div className="steps" role="list">
        {STEPS.map(([t, d, f], i) => (
          <div className="step" role="listitem" key={t}>
            <div className="n">Step {i + 1}</div>
            <h4>{t}</h4>
            <p>{d}</p>
            <p style={{ marginTop: 8 }}><code>{f}</code></p>
          </div>
        ))}
      </div>

      <h2 className="section-break" style={{ fontFamily: "var(--display)", fontSize: 24, letterSpacing: "-0.025em", margin: "24px 0 0" }}>Motifs with e-means</h2>

      {ex && mo && (
        <div className="bento free">
          <div className="cell s2">
            <h4>1. Take a pool's last 30 days</h4>
            <div className="support">
              {pool?.symbol ?? "?"} on {pool?.project}, {pool?.chain}, in the {ex.window_days} days before {month(ex.date)}. Only days before the decision date are used.
            </div>
            <div className="label" style={{ marginTop: 16 }}>Headline APY, daily</div>
            <MiniLine values={ex.apy_pct} color="var(--s-B)" fmt={(v) => apy(v)} />
            <div className="label" style={{ marginTop: 10 }}>TVL, daily</div>
            <MiniLine values={ex.tvl_usd} color="var(--s-R2)" fmt={(v) => usd(v)} />
          </div>
          <div className="cell s2">
            <h4>2. Turn it into 60 numbers, then find the nearest shape</h4>
            <div className="support">
              30 values of log(1 + APY) and 30 daily changes in log TVL, each standardised within the window so only the shape remains.
              The nearest of the {c?.k ?? 64} centroids is motif #{ex.motif_id}, at distance {num(ex.distance, 2)}.
            </div>
            <VectorBars vector={ex.vector} centroid={mo.centroids[ex.motif_id]} />
            <div className="small" style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8 }}>
              <span><span className="swatch" style={{ background: "var(--s-B)" }} /> APY shape</span>
              <span><span className="swatch" style={{ background: "var(--s-R2)" }} /> TVL changes</span>
              <span><span className="swatch" style={{ background: "var(--ink)", height: 2, width: 14, borderRadius: 1 }} /> centroid of motif #{ex.motif_id}</span>
            </div>
          </div>
        </div>
      )}

      <div className="bento free">
        <div className="cell s3">
          <h4>3. Two codebooks, each fitted only on the past</h4>
          <div className="support">Cluster ids from different codebooks are never mixed: validation uses the first, the holdout uses the second.</div>
          <Timeline holdoutStart={idx!.holdout_start} validationStart={idx!.validation_start} first={idx!.manifest.first_date}
            last={idx!.manifest.last_date} rowsVal={va?.fit_rows} rowsHo={ho?.fit_rows} />
        </div>
        <div className="cell">
          <h4>Settings</h4>
          <dl className="kv" style={{ marginTop: 14 }}>
            <dt>Motifs (k)</dt><dd>{c?.k}</dd>
            <dt>Window</dt><dd>{c?.window_days} days</dd>
            <dt>Epochs</dt><dd>{c?.nepochs}</dd>
            <dt>Sampling</dt><dd>every {c?.stride_days}th day</dd>
            <dt>Row cap</dt><dd>{c ? int(c.max_fit_rows) : "–"}</dd>
            <dt>Seed</dt><dd>{c?.seed}</dd>
          </dl>
          <div className="small push">From config/default.yaml</div>
        </div>
      </div>

      <div className="bento free">
        <div className="cell s2">
          <h4>4. Why e-means rather than Lloyd's k-means</h4>
          <div className="prose" style={{ fontSize: 14, marginTop: 10 }}>
            <p>Lloyd's algorithm alternates two full passes over every vector, assign then recompute, usually for about 25 iterations.</p>
            <p>e-means works on mini-batches. It keeps each cluster's running sum and count as an exponential moving average, revives clusters
              that go empty, and sets batch size and step from the data size, k and the number of epochs, so there is nothing to tune.</p>
            <p>We call <code>faiss.contrib.e_means.NumpyEmeans(60, {c?.k ?? 64}, nepochs={c?.nepochs ?? 3}, seed={c?.seed ?? 1234})</code> on
              float32 vectors and assign new windows to the nearest centroid in chunks. If e-means is unavailable the code falls back to faiss's
              Lloyd k-means, then scikit-learn, and records which one ran: here it was <b>{ho?.algorithm ?? "–"}</b>.</p>
          </div>
        </div>
        <div className="cell s2">
          <h4>The speed check, on {bench ? int(bench.rows) : "the"} real windows</h4>
          {bench ? (
            <>
              <CompareBars rows={[
                { label: "Fit time", a: bench.e_means.seconds, b: bench.lloyd_25_iter.seconds, fmt: (v) => `${v.toFixed(2)} s` },
                { label: "Held-out error (MSE)", a: bench.e_means.test_mse, b: bench.lloyd_25_iter.test_mse, fmt: (v) => v.toFixed(2) },
              ]} aLabel={`e-means, ${bench.e_means.epochs} epochs`} bLabel="Lloyd, 25 iterations" />
              <div className="support push">
                e-means took {num(bench.e_means.seconds / bench.lloyd_25_iter.seconds * 100, 0)}% of Lloyd's time, with a held-out error
                {" "}{bench.e_means.test_mse > bench.lloyd_25_iter.test_mse ? "slightly higher" : "no higher"}. The time saved is
                {" "}{num(Math.abs(bench.lloyd_25_iter.seconds - bench.e_means.seconds), 2)} s at this size, so the case for motifs rests on
                whether they improve the picks, below.
              </div>
            </>
          ) : <div className="support">The benchmark was run on the real data only.</div>}
          <div className="small" style={{ marginTop: 8 }}>From data/work/frozen/motif_benchmark.json</div>
        </div>
      </div>

      {sel && <Ablation sel={sel} />}

      <Card title="6. The guards that make the result trustworthy" source={["tests/", "picker/evaluate.py"]}>
        <div className="grid g3" style={{ gap: 20 }}>
          {[
            ["No look-ahead in features", "Scrambling or deleting every data point on or after a decision date leaves every feature bit-identical."],
            ["No look-ahead in motifs", "Scrambling all data from 1 Jan 2025 leaves the holdout codebook's training windows unchanged; changing data before it does change them."],
            ["Purged folds", "No 2025–26 date reaches training or validation, and every training window closes before its fold begins."],
            ["Only allowed inputs", "Any model input outside the feature allow-list is refused; as-of-today snapshot fields never reach a feature."],
            ["Fixed file layouts", "Each data file must match its contract: no missing or extra column, wrong type or duplicate key."],
            ["One-time holdout", "The holdout refuses to run without the lock, or if the lock, config or data changed; it lists any code changed since."],
          ].map(([t, d]) => (
            <div key={t}><div style={{ fontWeight: 700 }}>{t}</div><div className="small" style={{ marginTop: 4, fontSize: 14 }}>{d}</div></div>
          ))}
        </div>
      </Card>
    </>
  );
}

function Ablation({ sel }: { sel: Selection }) {
  const at = (fs: string) => {
    const e = sel.feature_sets[fs];
    if (!e) return null;
    return { ...Object.entries(e.lambda_table).find(([l]) => +l === e.lambda)![1], lambda: e.lambda };
  };
  const w = at("with_motifs"), wo = at("without_motifs");
  if (!w || !wo) return null;
  const picks = (p: number) => Math.round(p * 360);
  return (
    <div className="bento free">
      <div className="cell s2">
        <h4>5. Did the motifs help? The 2024 ablation</h4>
        <div className="support">The same model with and without the two motif features, each at its own best λ, on the 12 validation months.</div>
        <table className="table" style={{ marginTop: 12 }}>
          <thead><tr><th></th><th className="r">Precision@30</th><th className="r">Realised APY</th><th className="r">Collapsed</th></tr></thead>
          <tbody>
            {[["With motifs", w], ["Without motifs", wo]].map(([n, r]) => {
              const x = r as typeof w;
              return <tr key={n as string}><td style={{ fontWeight: 700 }}>{n as string}</td><td className="r">{pct(x.precision_at_k, 1)}</td>
                <td className="r">{apy(x.mean_yield)}</td><td className="r">{pct(x.collapse_share, 1)}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      <div className="cell s2">
        <h4>Verdict: {sel.motifs_kept ? "kept" : "dropped"}</h4>
        <div className={`figure ${sel.motifs_kept ? "up" : ""}`}>{sel.motifs_kept ? "Motifs in the model" : "Motifs left out"}</div>
        <div className="support push">
          The rule, fixed before looking: keep the motifs only if they raise validation Precision@30. The margin was
          {" "}{Math.abs(picks(w.precision_at_k) - picks(wo.precision_at_k))} good picks out of 360 in favour of {w.precision_at_k > wo.precision_at_k ? "keeping" : "dropping"} them,
          close to the one-pick difference that changing machines alone produced, so this is not a strong preference either way.
        </div>
      </div>
    </div>
  );
}

function MiniLine({ values, color, fmt }: { values: number[]; color: string; fmt: (v: number) => string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 70, lo = Math.min(...values), hi = Math.max(...values);
  const x = scaleLinear().domain([0, values.length - 1]).range([4, Math.max(10, w - 70)]);
  const y = scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).range([h - 6, 6]);
  return (
    <div ref={ref} className="chart" style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label={`From ${fmt(values[0])} to ${fmt(values[values.length - 1])}`}>
          <path d={line<number>().x((_, i) => x(i)).y((v) => y(v))(values) ?? ""} fill="none" stroke={color} strokeWidth={2} />
          <text x={w - 64} y={y(values[values.length - 1])} dy="0.32em">{fmt(values[values.length - 1])}</text>
          {Math.abs(y(hi) - y(values[values.length - 1])) > 16 && <text x={w - 64} y={y(hi)} dy="0.9em" style={{ fontSize: 10.5 }}>max {fmt(hi)}</text>}
        </svg>
      )}
    </div>
  );
}

function VectorBars({ vector, centroid }: { vector: number[]; centroid: number[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 220, n = vector.length;
  const x = scaleBand<number>().domain(vector.map((_, i) => i)).range([0, w]).paddingInner(0.25);
  const m = Math.max(2.5, ...vector.map(Math.abs), ...centroid.map(Math.abs));
  const y = scaleLinear().domain([-m, m]).range([h - 18, 6]);
  const cl = line<number>().x((_, i) => x(i)! + x.bandwidth() / 2).y((v) => y(v));
  return (
    <div ref={ref} className="chart" style={{ height: h, marginTop: 14 }}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label="The 60-number vector of this window and the centroid of its nearest motif">
          <line x1={0} x2={w} y1={y(0)} y2={y(0)} className="axis-line" />
          {vector.map((v, i) => (
            <rect key={i} x={x(i)} width={x.bandwidth()} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(v) - y(0)))} rx={1.5}
              fill={i < n / 2 ? "var(--s-B)" : "var(--s-R2)"} opacity={0.85} />
          ))}
          <path d={cl(centroid.slice(0, n / 2)) ?? ""} fill="none" stroke="var(--ink)" strokeWidth={1.6} />
          <path d={cl(centroid.slice(n / 2)) ?? ""} transform={`translate(${x(n / 2)! - x(0)!},0)`} fill="none" stroke="var(--ink)" strokeWidth={1.6} />
          <line x1={x(n / 2)! - 2} x2={x(n / 2)! - 2} y1={6} y2={h - 18} stroke="var(--hair)" strokeDasharray="0" />
          <text x={0} y={h - 2}>APY, days −30 to −1</text>
          <text x={x(n / 2)} y={h - 2}>TVL change, days −30 to −1</text>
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
  const h = 170;
  const band = (from: string, to: string, yy: number, color: string, text: string, sub?: string) => (
    <g>
      <rect x={x(D(from))} y={yy} width={Math.max(2, x(D(to)) - x(D(from)))} height={26} rx={8} fill={color} />
      <text x={x(D(from)) + 10} y={yy + 17} style={{ fill: "#05010f", fontWeight: 700, fontSize: 12 }}>{text}</text>
      {sub && <text x={x(D(to)) + 8} y={yy + 17} style={{ fontSize: 12 }}>{sub}</text>}
    </g>
  );
  return (
    <div ref={ref} className="chart" style={{ height: h, marginTop: 18 }}>
      {w > 0 && (
        <svg width={w} height={h} role="img" aria-label="Which windows trained which codebook, and which months each was used on">
          {band(first, validationStart, 0, "#8ab4f8", "Validation codebook fitted", rowsVal ? `${int(rowsVal)} windows` : undefined)}
          {band(first, holdoutStart, 40, "#22d3ee", "Holdout codebook fitted", rowsHo ? `${int(rowsHo)} windows` : undefined)}
          {band(validationStart, holdoutStart, 86, "#c9c9d4", "Validation: 2024")}
          {band(holdoutStart, last, 86, "#3987e5", "Holdout: scored once")}
          {x.ticks(6).map((t) => (
            <g key={+t}><line x1={x(t)} x2={x(t)} y1={122} y2={128} stroke="var(--hair)" />
              <text x={x(t)} y={146} textAnchor="middle">{t.getUTCFullYear()}</text></g>
          ))}
          <line x1={x(D(holdoutStart))} x2={x(D(holdoutStart))} y1={0} y2={128} stroke="var(--ink)" strokeWidth={1.2} />
          <text x={x(D(holdoutStart)) + 6} y={164} style={{ fill: "var(--ink)", fontWeight: 700 }}>{day(holdoutStart)}: nothing after this line reaches the codebook</text>
        </svg>
      )}
    </div>
  );
}

function CompareBars({ rows, aLabel, bLabel }: { rows: { label: string; a: number; b: number; fmt: (v: number) => string }[]; aLabel: string; bLabel: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 16 }}>
      {rows.map((r) => {
        const top = Math.max(r.a, r.b);
        return (
          <div key={r.label}>
            <div className="label" style={{ marginBottom: 8 }}>{r.label}</div>
            {[[aLabel, r.a, "var(--s-B)"], [bLabel, r.b, "var(--dim)"]].map(([n, v, col]) => (
              <div key={n as string} style={{ display: "grid", gridTemplateColumns: "150px 1fr 70px", gap: 10, alignItems: "center", marginBottom: 6 }}>
                <div className="small">{n as string}</div>
                <div style={{ background: "var(--wash)", borderRadius: 6, height: 10 }}>
                  <div style={{ width: `${((v as number) / top) * 100}%`, height: "100%", borderRadius: 6, background: col as string }} />
                </div>
                <div className="num" style={{ textAlign: "right", fontWeight: 700, fontSize: 13 }}>{r.fmt(v as number)}</div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
