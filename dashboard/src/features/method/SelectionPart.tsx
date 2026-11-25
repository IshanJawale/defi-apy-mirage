import { useSelection } from "../../data/hooks";
import { color } from "../../domain/approaches";
import { month } from "../../domain/format";
import { CategoryLines } from "../../charts/CategoryLines";
import { Section } from "../../ui/Section";
import { tableCss as t } from "../../ui/misc";
import { EmptyState, Skeleton } from "../../ui/states";
import l from "../../pages/layout.module.css";

const pctDec = (v: number, dec: number) => `${(v * 100).toFixed(Math.max(0, dec - 2))}%`;
const label = (name: string) => name.replace(/_/g, " ");

export function SelectionPart() {
  const sel = useSelection();
  if (sel === undefined) return <Skeleton h={420} />;
  if (!sel) return <EmptyState title="No selection exported">The validation step has not been run for this source.</EmptyState>;
  const ch = sel.feature_sets[sel.chosen_feature_set];
  const grid = Object.keys(ch.lambda_table).map(Number).sort((a, b) => a - b);
  const at = (tbl: Record<string, { precision_at_k: number }>, x: number) => Object.entries(tbl).find(([k]) => +k === x)?.[1].precision_at_k ?? null;
  return (
    <>
      <Section eyebrow="4.3 · Selection" title={<>How <span className="nocase">λ</span> and the trees were chosen</>}
        deck={`On the four quarters of 2024, each trained only on months whose 30-day outcome had closed before the quarter began. λ = ${ch.lambda} was locked because it made the most good picks.`}
        source={["reports/selection.json"]}>
        <CategoryLines xs={grid} xTitle="λ, APY points per unit of collapse probability" yTitle="Good picks on 2024, Precision@30" highlight={ch.lambda} highlightLabel="locked"
          yFormat={(v) => `${(v * 100).toFixed(1)}%`} decimals={pctDec} height={320} label="Precision at 30 on 2024 by λ for each feature set"
          series={[
            ...Object.entries(sel.feature_sets).map(([name, fs]) => ({ key: name, label: `${label(name)}${name === sel.chosen_feature_set ? " (chosen)" : ""}`,
              color: name === sel.chosen_feature_set ? color("B") : "var(--ink-3)", dash: name === sel.chosen_feature_set ? undefined : "5 3", values: grid.map((x) => at(fs.lambda_table, x)) })),
            { key: "lin", label: "linear model", color: color("B_lin"), dash: "2 3", values: grid.map((x) => at(sel.linear.lambda_table, x)) },
          ]} />
      </Section>
      <div className={l.cols2}>
        <Section level={3} title="Trees chosen" source={["reports/selection.json"]}>
          <div className={t.wrap}>
            <table className={t.table}>
              <thead><tr><th>Model</th><th className={t.r}>Leaves</th><th className={t.r}>Min. rows per leaf</th><th className={t.r}>Score</th></tr></thead>
              <tbody>
                {Object.entries(sel.feature_sets).flatMap(([name, fs]) => [
                  <tr key={`${name}r`}><td>{label(name)}, yield</td><td className={t.r}>{fs.regressor.num_leaves}</td><td className={t.r}>{fs.regressor.min_data_in_leaf}</td><td className={t.r}>ρ {fs.regressor.spearman.toFixed(3)}</td></tr>,
                  <tr key={`${name}c`}><td>{label(name)}, collapse</td><td className={t.r}>{fs.classifier.num_leaves}</td><td className={t.r}>{fs.classifier.min_data_in_leaf}</td><td className={t.r}>log loss {fs.classifier.log_loss.toFixed(3)}</td></tr>,
                ])}
              </tbody>
            </table>
          </div>
        </Section>
        <Section level={3} title="Purged folds" source={["reports/selection.json"]}>
          <div className={t.wrap}>
            <table className={t.table}>
              <thead><tr><th>Trained on windows closed before</th><th>Then tested on</th></tr></thead>
              <tbody>{sel.folds.map((f) => <tr key={f.train_before}><td>{month(f.train_before)}</td><td>{f.months.map((x) => month(x).split(" ")[0]).join(", ")} {month(f.months[0]).split(" ")[1]}</td></tr>)}</tbody>
            </table>
          </div>
        </Section>
      </div>
    </>
  );
}
