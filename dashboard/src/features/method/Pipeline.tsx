import { useIndex, useMotifs } from "../../data/hooks";
import { Section } from "../../ui/Section";
import { Skeleton } from "../../ui/states";
import { Timeline } from "./figures";
import m from "./method.module.css";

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

const TESTS: [string, string][] = [
  ["No look-ahead in features", "Scrambling or deleting every data point on or after a decision date leaves every feature bit-identical."],
  ["No look-ahead in shapes", "Scrambling all data from 1 Jan 2025 leaves the holdout shapes' training windows unchanged; changing data before it does change them."],
  ["Purged folds", "No 2025–26 date reaches training or validation, and every training window closes before its fold begins."],
  ["Only allowed inputs", "Any model input outside the feature allow-list is refused; as-of-today snapshot fields never reach a feature."],
  ["Fixed file layouts", "Each data file must match its contract: no missing or extra column, wrong type or duplicate key."],
  ["A one-time holdout", "The holdout refuses to run without the lock, or if the lock, config or data changed; it lists any code changed since."],
];

export function Pipeline() {
  const idx = useIndex(), mo = useMotifs();
  return (
    <>
      <Section eyebrow="4.1 · Pipeline" title="Eight steps, in order" deck="The unusual one is step 4: describing the shape of a pool's recent history.">
        <ol className={m.steps}>
          {STEPS.map(([title, text, file], i) => (
            <li key={title} className={`${m.step} ${i === 3 || i === 6 ? m.stepKey : ""}`}>
              <span className={m.stepTitle}>{title}</span>
              <span className={m.stepText}>{text}</span>
              <code className={m.file}>{file}</code>
            </li>
          ))}
        </ol>
      </Section>
      <Section eyebrow="Time" title="Two sets of shapes, each learned only from the past"
        deck="The shapes used to choose on 2024 were learned before 2024; the shapes used on the holdout were learned before 2025. Their motif numbers are never mixed.">
        {!idx || mo === undefined ? <Skeleton h={190} /> : (
          <Timeline holdoutStart={idx.holdout_start} validationStart={idx.validation_start} first={idx.manifest.first_date} last={idx.manifest.last_date}
            rowsVal={mo?.info?.val?.fit_rows} rowsHo={mo?.info?.ho?.fit_rows} />
        )}
      </Section>
      <Section eyebrow="Guarantees" title="What the tests guarantee" source={["tests/", "picker/evaluate.py"]}>
        <div className={m.tests}>
          {TESTS.map(([title, text]) => <div key={title} className={m.test}><div className={m.testTitle}>{title}</div><p className={m.testText}>{text}</p></div>)}
        </div>
      </Section>
    </>
  );
}
