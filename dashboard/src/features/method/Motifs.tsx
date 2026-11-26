import { lazy, Suspense, useMemo, useState } from "react";
import { rows } from "../../data/load";
import { useIndex, useMotifs, usePools, useSelection } from "../../data/hooks";
import { atLambda } from "../../data/selectors";
import type { MotifProfile, Motifs, Selection } from "../../data/types";
import { apy, int, month, num, pct, usd } from "../../domain/format";
import { Scatter } from "../../charts/Scatter";
import { PairedBars } from "../../charts/Bars";
import { Section } from "../../ui/Section";
import { Figure, Ledger } from "../../ui/Ledger";
import { Segmented } from "../../ui/controls";
import { KeyValues, tableCss as t } from "../../ui/misc";
import { EmptyState, Skeleton } from "../../ui/states";
import { MiniLine, VectorBars } from "./figures";
import l from "../../pages/layout.module.css";
import m from "./method.module.css";

const MotifLandscape = lazy(() => import("../../three/MotifLandscape").then((x) => ({ default: x.MotifLandscape })));

export function MotifsPart() {
  const idx = useIndex(), mo = useMotifs(), sel = useSelection(), pools = usePools();
  if (idx === undefined || mo === undefined || sel === undefined || pools === undefined) return <Skeleton h={520} />;
  if (!mo) return <EmptyState title="No motifs exported">The motif step has not been run for this source.</EmptyState>;
  const c = idx?.config?.motifs;
  const ex = mo.example ?? null;
  const pool = ex ? pools?.find((p) => p.pool_id === ex.pool_id) : null;
  const ho = mo.info?.ho;
  const bench = mo.benchmark;
  return (
    <>
      {ex && (
        <Section eyebrow="4.2 · Motifs" title="A pool's month as 60 numbers"
          deck={`${pool?.symbol ?? "?"} on ${pool?.project}, ${pool?.chain}: the ${ex.window_days} days before 1 ${month(ex.date)}. Only days before the decision date are used.`}
          source={["data/frozen/pool_daily.parquet through picker.motifs", "data/work/frozen/motif_centroids_ho.npy"]}>
          <div className={l.split}>
            <div className={l.stack}>
              <div><div className={labelCls}>What the pool did: headline APY</div><MiniLine values={ex.apy_pct} color="var(--s-B)" fmt={(v) => apy(v, 0)} label="Headline APY" /></div>
              <div><div className={labelCls}>and TVL</div><MiniLine values={ex.tvl_usd} color="var(--ink)" fmt={(v) => usd(v)} label="TVL" /></div>
            </div>
            <div>
              <div className={labelCls}>What the model sees: each half standardised, so only the shape is left</div>
              <VectorBars vector={ex.vector} centroid={mo.centroids[ex.motif_id]} />
              <p className={l.prose}>The nearest of the {c?.k ?? mo.centroids.length} shapes is motif #{ex.motif_id}, at distance {num(ex.distance, 2)}. The motif number and the distance become two features.</p>
            </div>
          </div>
        </Section>
      )}
      {mo.profile && <Landscape mo={mo} />}
      <div className={l.cols2}>
        <Section eyebrow="Why e-means" title="Fast enough not to matter"
          deck={`Lloyd's k-means makes full passes over every vector for about 25 rounds. e-means works on small batches with running averages, revives empty clusters, and sets its own batch size and step, so there is nothing to tune. This run used: ${ho?.algorithm ?? "–"}.`}
          source={["data/work/frozen/motif_benchmark.json"]}>
          {bench ? (
            <>
              <PairedBars rows={[
                { key: "t", label: `Time to fit, ${int(bench.rows)} real windows`, values: [
                  { key: "e", label: `e-means, ${bench.e_means.epochs} passes`, v: bench.e_means.seconds, color: "var(--s-B)", text: `${bench.e_means.seconds.toFixed(2)} s` },
                  { key: "l", label: "Lloyd, 25 rounds", v: bench.lloyd_25_iter.seconds, color: "var(--ink-3)", text: `${bench.lloyd_25_iter.seconds.toFixed(2)} s` }] },
                { key: "m", label: "Error on a sample of the training windows (MSE)", values: [
                  { key: "e", label: "e-means", v: bench.e_means.test_mse, color: "var(--s-B)", text: bench.e_means.test_mse.toFixed(2) },
                  { key: "l", label: "Lloyd", v: bench.lloyd_25_iter.test_mse, color: "var(--ink-3)", text: bench.lloyd_25_iter.test_mse.toFixed(2) }] },
              ]} />
              <p className={l.prose}>
                e-means took {num((bench.e_means.seconds / bench.lloyd_25_iter.seconds) * 100, 0)}% of Lloyd's time, with
                {bench.e_means.test_mse > bench.lloyd_25_iter.test_mse ? " a slightly higher" : " no higher"} error. At this size that saves {num(Math.abs(bench.lloyd_25_iter.seconds - bench.e_means.seconds), 2)} seconds,
                so the case for motifs rests on whether they improve the picks. The error is measured on 50,000 of the same windows both
                methods were fitted on, so it is a training error, not a held-out one; it compares the two fits, not how well the shapes generalise.
              </p>
            </>
          ) : <p className={l.prose}>The speed check was run on the real data only.</p>}
        </Section>
        <Section eyebrow="Settings" title="Motif configuration" source={["config/default.yaml"]}>
          <KeyValues items={[
            ["Shapes (k)", c?.k ?? "–"], ["Window", c ? `${c.window_days} days` : "–"], ["Passes over the data", c?.nepochs ?? "–"],
            ["Sampling", c ? `every ${c.stride_days}th day` : "–"], ["Row cap", c ? int(c.max_fit_rows) : "–"], ["Seed", c?.seed ?? "–"],
          ]} />
        </Section>
      </div>
      {sel && <Ablation sel={sel} />}
    </>
  );
}

function Landscape({ mo }: { mo: Motifs }) {
  const profile = useMemo(() => rows<MotifProfile>(mo.profile), [mo]);
  const [series, setSeries] = useState<"apy" | "tvl">("apy");
  const [pick, setPick] = useState<number | null>(null);
  const p = profile.find((x) => x.motif_id === pick);
  return (
    <Section eyebrow="The vocabulary" title={`All ${profile.length} shapes, and what followed each`}
      deck="Each ribbon is one shape. Front to back runs from the shapes least often followed by a collapse to the most. The scatter is the same shapes by what followed them on training months only; selecting in either selects in both."
      right={<Segmented label="Show" options={["apy", "tvl"] as const} value={series} onChange={setSeries} format={(x) => (x === "apy" ? "APY shape" : "TVL change")} />}
      source={["data/work/frozen/motif_centroids_ho.npy", "data/work/frozen/motif_profile_ho.csv"]}>
      <Suspense fallback={<Skeleton h="min(72vh, 760px)" label="Loading the 3D view" />}>
        <MotifLandscape centroids={mo.centroids} profile={profile} series={series} selected={pick} onSelect={setPick} />
      </Suspense>
      <div className={l.split}>
        <div className={m.pick}>
          {p ? (
            <Ledger cols={3}>
              <Figure size="s" strong label={`Shape #${p.motif_id}, collapsed`} value={pct(p.collapse_rate, 1)} />
              <Figure size="s" strong label="Median paid" value={apy(p.median_yield)} />
              <Figure size="s" strong label="Pool-months" value={int(p.rows)} />
            </Ledger>
          ) : <p className={l.prose}>Pick a shape, in the 3D view or the scatter, to see its numbers.</p>}
        </div>
        <Scatter points={profile.map((q) => ({ id: q.motif_id, x: q.median_yield, y: q.collapse_rate, size: q.rows, color: "var(--ink-2)" }))}
          selected={pick} onSelect={setPick} xFormat={(v) => `${v}%`} yFormat={(v) => pct(v)} xTitle="Median APY paid after the shape" yTitle="Share followed by a collapse"
          label="Each shape by the share collapsed and the median yield that followed"
          tooltip={(id) => { const q = profile.find((x) => x.motif_id === id)!; return { title: `Shape #${id}`, rows: [
            { key: "c", label: "Collapsed", value: pct(q.collapse_rate, 1) }, { key: "y", label: "Median paid", value: apy(q.median_yield) }, { key: "n", label: "Pool-months", value: int(q.rows) }] }; }} />
      </div>
    </Section>
  );
}

function Ablation({ sel }: { sel: Selection }) {
  const at = (fs: string) => { const e = sel.feature_sets[fs]; return e ? atLambda(e.lambda_table, e.lambda) : undefined; };
  const w = at("with_motifs"), wo = at("without_motifs");
  if (!w || !wo) return null;
  const n = (x: number) => Math.round(x * 360);
  return (
    <Section eyebrow="Ablation" title={`Did the shapes help? ${sel.motifs_kept ? "Yes, narrowly." : "No."}`}
      deck={`The rule was fixed before looking: keep the shape features only if the model with them makes more good picks on 2024. They ${sel.motifs_kept ? "won" : "lost"} by ${Math.abs(n(w.precision_at_k) - n(wo.precision_at_k))} good picks out of 360, close to the one-pick difference that moving to a different computer produced. ${sel.motifs_kept ? "They stay in." : "They were left out of the final model."}`}
      source={["reports/selection.json"]}>
      <div className={t.wrap}>
        <table className={t.table}>
          <thead><tr><th>2024 validation, top 30</th><th className={t.r}>Good picks</th><th className={t.r}>Paid</th><th className={t.r}>Collapsed</th></tr></thead>
          <tbody>
            {([["With the shape features", w], ["Without them", wo]] as const).map(([name, r]) => (
              <tr key={name}><td className={t.strong}>{name}</td><td className={t.r}>{n(r.precision_at_k)} of 360</td><td className={t.r}>{apy(r.mean_yield)}</td><td className={t.r}>{pct(r.collapse_share, 1)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

const labelCls = m.miniLabel;
