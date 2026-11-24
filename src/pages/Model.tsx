import { useState } from "react";
import { useData, type Selection } from "../data";
import { Card, Loading, Segmented, Stat, SyntheticBanner } from "../components/ui";
import { CatChart } from "../charts/CatChart";
import { HBars } from "../charts/Small";
import { apy, month, pct } from "../format";
import { color, NAMES, SHORT } from "../theme";

type M = "precision_at_k" | "mean_yield" | "collapse_share";
const LBL: Record<M, string> = { precision_at_k: "Precision@30", mean_yield: "Realised APY", collapse_share: "Collapse share" };

export default function Model() {
  const sel = useData<Selection>("selection.json");
  const [m, setM] = useState<M>("precision_at_k");
  if (sel === undefined) return <Loading h={420} />;
  if (!sel) return <Card><div className="empty">No validation results yet: run <code>python run_all.py --check</code>.</div></Card>;
  const ch = sel.feature_sets[sel.chosen_feature_set];
  const grid = Object.keys(ch.lambda_table).map(Number).sort((a, b) => a - b);
  const at = (t: Record<string, { [k in M]: number }>, l: number) => Object.entries(t).find(([k]) => +k === l)?.[1];
  const fmt = (v: number) => (m === "mean_yield" ? `${v.toFixed(1)}%` : `${(v * 100).toFixed(1)}%`);
  const sets = Object.entries(sel.feature_sets);
  const chosenRow = at(ch.lambda_table, ch.lambda)!;
  return (
    <>
      <SyntheticBanner />
      <div className="card fade-in" style={{ color: "var(--ink-2)", padding: "16px 20px" }}>
        Everything here was chosen on the <b>12 months of 2024</b> only, before the holdout was touched. Folds are quarterly; each
        trains on decision dates whose 30-day outcome window closed before the quarter starts (the purge).
      </div>
      <div className="grid g4">
        <Card><Stat label="Feature set" value={sel.chosen_feature_set.replace("_", " ")} foot={sel.motifs_kept ? "motif features kept" : "motif features dropped by the ablation"} /></Card>
        <Card><Stat label="λ (APY pts per unit P(collapse))" value={ch.lambda} foot={`grid ${grid.join(", ")}`} /></Card>
        <Card><Stat label="Validation Precision@30" value={pct(ch.validation_precision_at_k, 1)} foot={`realised APY ${apy(ch.validation_mean_yield)}`} /></Card>
        <Card><Stat label="Yield model, within-month Spearman" value={ch.regressor.spearman.toFixed(3)} foot="rank correlation, predicted vs realised" /></Card>
      </div>

      <div className="grid g-main">
        <Card title="Choosing λ on the validation months" sub="The ring marks the locked choice"
          right={<Segmented options={Object.keys(LBL) as M[]} value={m} onChange={setM} format={(x) => LBL[x]} />} source={["reports/selection.json"]}>
          <CatChart xs={grid} xLabel="λ, APY points per unit collapse probability" highlight={ch.lambda} yFormat={fmt} height={320}
            series={[
              ...sets.map(([name, fs]) => ({ key: name, label: name.replace("_", " "), color: name === sel.chosen_feature_set ? "var(--s-B)" : "var(--slate)",
                values: grid.map((l) => at(fs.lambda_table, l)?.[m] ?? null) })),
              { key: "lin", label: "linear", color: "var(--s-B_lin)", values: grid.map((l) => at(sel.linear.lambda_table, l)?.[m] ?? null) },
            ]} />
          <div className="card-sub" style={{ marginTop: 8 }}>
            Precision@30 counts any pick above the month's median yield and without a collapse as good, so it keeps rising with λ while
            yield falls. The grid is the brief's; on it, “highest validation yield with no more collapses than A” picks the same λ.
          </div>
        </Card>
        <Card title="Same months, the simple rules" sub="Top 30, 2024 validation" source={["reports/selection.json"]}>
          <div className="stat-label" style={{ marginBottom: 10 }}>Realised APY</div>
          <HBars format={(v) => `${v.toFixed(1)}%`} rows={[...sel.rules_on_validation.map((r) => ({ key: r.approach, label: `${SHORT[r.approach]}`, value: r.mean_yield, color: color(r.approach) })),
            { key: "B", label: "B (chosen)", value: chosenRow.mean_yield, color: color("B") }]} />
          <div className="stat-label" style={{ margin: "18px 0 10px" }}>Collapse share</div>
          <HBars format={(v) => pct(v, 1)} rows={[...sel.rules_on_validation.map((r) => ({ key: r.approach, label: `${SHORT[r.approach]}`, value: r.collapse_share, color: color(r.approach) })),
            { key: "B", label: "B (chosen)", value: chosenRow.collapse_share, color: color("B") }]} />
          <div className="stat-label" style={{ margin: "18px 0 10px" }}>Precision@30</div>
          <HBars format={(v) => pct(v, 1)} max={1} rows={[...sel.rules_on_validation.map((r) => ({ key: r.approach, label: `${SHORT[r.approach]}`, value: r.precision_at_k, color: color(r.approach) })),
            { key: "B", label: "B (chosen)", value: chosenRow.precision_at_k, color: color("B") }]} />
          <div className="card-sub" style={{ marginTop: 12 }}>{sel.rules_on_validation.map((r) => `${SHORT[r.approach]}: ${NAMES[r.approach]}`).join("; ")}</div>
        </Card>
      </div>

      <div className="grid g2">
        <Card flush title="Hyperparameters chosen" sub="LightGBM, per feature set" source={["reports/selection.json"]}>
          <table className="table">
            <thead><tr><th style={{ paddingLeft: 22 }}>Feature set</th><th>Model</th><th className="r">num_leaves</th><th className="r">min_data_in_leaf</th><th className="r" style={{ paddingRight: 22 }}>Criterion</th></tr></thead>
            <tbody>
              {sets.flatMap(([name, fs]) => [
                <tr key={name + "r"}><td style={{ paddingLeft: 22 }}>{name.replace("_", " ")}</td><td>yield (Huber)</td><td className="r">{fs.regressor.num_leaves}</td><td className="r">{fs.regressor.min_data_in_leaf}</td><td className="r" style={{ paddingRight: 22 }}>Spearman {fs.regressor.spearman.toFixed(4)}</td></tr>,
                <tr key={name + "c"}><td style={{ paddingLeft: 22 }}>{name.replace("_", " ")}</td><td>collapse (binary)</td><td className="r">{fs.classifier.num_leaves}</td><td className="r">{fs.classifier.min_data_in_leaf}</td><td className="r" style={{ paddingRight: 22 }}>log loss {fs.classifier.log_loss.toFixed(4)}</td></tr>,
              ])}
            </tbody>
          </table>
        </Card>
        <Card flush title="Validation folds" sub="Purged: training windows close before the fold starts" source={["reports/selection.json"]}>
          <table className="table">
            <thead><tr><th style={{ paddingLeft: 22 }}>Train on windows closed before</th><th style={{ paddingRight: 22 }}>Validate on</th></tr></thead>
            <tbody>{sel.folds.map((f) => <tr key={f.train_before}><td style={{ paddingLeft: 22 }}>{month(f.train_before)}</td><td style={{ paddingRight: 22 }}>{f.months.map((x) => month(x)).join(", ")}</td></tr>)}</tbody>
          </table>
          <div className="card-sub" style={{ padding: "12px 22px 0" }}>
            The same machine reproduces these numbers exactly; another OS or CPU moved validation Precision@30 by one pick in 360
            and changed no choice (DECISIONS.md). Choices separated by a few picks are not strong preferences.
          </div>
        </Card>
      </div>
    </>
  );
}
