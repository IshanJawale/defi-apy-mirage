import { useIndex, useMonths } from "../../data/hooks";
import type { Period } from "../../data/types";
import { day, int, month, monthTick, stamp } from "../../domain/format";
import { ColumnBars } from "../../charts/Bars";
import { Section } from "../../ui/Section";
import { Figure, Ledger } from "../../ui/Ledger";
import { Dot } from "../../ui/controls";
import { tableCss as t } from "../../ui/misc";
import { Notice, Skeleton } from "../../ui/states";
import { css } from "../../charts/core";
import l from "../../pages/layout.module.css";
import m from "./method.module.css";

const PERIOD: Record<Period, { label: string; color: string }> = {
  training: { label: "Training", color: "var(--period-training)" },
  validation: { label: "Validation (2024)", color: "var(--period-validation)" },
  holdout: { label: "Holdout", color: "var(--period-holdout)" },
};

export function DataPart() {
  const idx = useIndex(), months = useMonths();
  if (!idx || months === undefined) return <Skeleton h={420} />;
  const mf = idx.manifest;
  return (
    <>
      <Section eyebrow="4.4 · Data" title="What went in" source={["data/frozen/MANIFEST.json"]}>
        <Ledger cols={4}>
          <Figure strong label="Pools listed" value={int(mf.pools_listed)} foot={`${int(mf.pools_with_history)} with history`} />
          <Figure strong label="Daily rows" value={int(mf.daily_rows)} foot={`${day(mf.first_date)} to ${day(mf.last_date)}`} />
          <Figure strong label="Histories that ended early" value={int(mf.pools_whose_history_ended)} foot="last point more than 7 days before the snapshot" />
          <Figure strong label="Fetched" value={day(mf.fetched_at.slice(0, 10))} foot={mf.data_source} />
        </Ledger>
      </Section>
      <Notice tone="warn" title="Survivorship bias.">
        The pool list holds pools alive at the snapshot ({day(mf.snapshot_date)}). Only {int(mf.pools_whose_history_ended)} of {int(mf.pools_with_history)} listed pools have a
        history that ended early, so pools that died before the snapshot are almost all missing. Collapse rates are lower bounds, and a risk-loving rule such as A looks
        better in this backtest than it would have in reality.
      </Notice>
      <Section eyebrow="Eligibility" title="Eligible pools at each decision date" deck="TVL ≥ $1M on the last day before t, at least 30 days of history, last point no more than 7 days old."
        source={["data/work/<source>/panel.parquet"]}>
        <div className={css.legend}>{(Object.keys(PERIOD) as Period[]).filter((p) => months?.some((x) => x.period === p)).map((p) =>
          <span key={p} className={css.legendItem}><Dot color={PERIOD[p].color} />{PERIOD[p].label}</span>)}</div>
        <ColumnBars data={(months ?? []).map((x) => ({ key: x.date, v: x.eligible, color: PERIOD[x.period].color }))} height={280} yFormat={int} yTitle="Eligible pools"
          label="Eligible pools per decision date, coloured by period" tickLabel={(k, i, step) => (i % step === 0 ? monthTick(k) : null)}
          tooltip={(d) => { const x = months!.find((q) => q.date === d.key)!; return { title: month(d.key), rows: [
            { key: "e", label: "Eligible pools", value: int(x.eligible) }, { key: "c", label: "With a capped APY day", value: int(x.capped) }, { key: "p", label: "Period", value: PERIOD[x.period].label }] }; }} />
        {idx.visible_until && <p className={l.prose}>Holdout months are not exported until the holdout has been scored.</p>}
      </Section>
      <div className={l.cols2}>
        <Section level={3} title="Sources">
          <div className={m.sourceList}>
            <div className={m.sourceItem}><b>DefiLlama yields API, pool list</b><p><code>https://yields.llama.fi/pools</code>: pool ids and static descriptors only; every as-of-today field is dropped at load.</p></div>
            <div className={m.sourceItem}><b>DefiLlama yields API, pool history</b><p><code>https://yields.llama.fi/chart/&lt;pool_id&gt;</code>: daily TVL, APY, base APY, reward APY.</p></div>
            <p className={l.prose}>Free and keyless. {int(mf.charts_on_disk)} histories on disk. Fetched {stamp(mf.fetched_at)}.</p>
          </div>
        </Section>
        <Section level={3} title="Frozen files and the lock" deck="The holdout refuses to run if any of these hashes changes." source={["data/frozen/MANIFEST.json", "locks/<source>.lock.json"]}>
          <div className={t.wrap}>
            <table className={t.table}>
              <thead><tr><th>File</th><th>SHA-256</th></tr></thead>
              <tbody>
                {Object.entries(mf.files).map(([f, h]) => <tr key={f}><td>{f}</td><td><code className={m.mono}>{h}</code></td></tr>)}
                {idx.stamp && <tr><td>lock</td><td><code className={m.mono}>{idx.stamp.lock_sha256}</code></td></tr>}
              </tbody>
            </table>
          </div>
          {idx.stamp && <p className={l.prose}>Holdout scored {stamp(idx.stamp.scored_at)}. Git commit: {idx.stamp.git?.commit ?? "none recorded (the lock pins the SHA-256 of every source file instead)"}.</p>}
        </Section>
      </div>
    </>
  );
}
