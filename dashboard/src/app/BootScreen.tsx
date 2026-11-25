import { useEffect, useMemo, useState } from "react";
import { PoolField, syntheticField, type Phase } from "../features/landing/PoolField";
import s from "./boot.module.css";

const STEPS: { phase: Phase; text: string }[] = [
  { phase: "scan", text: "Reading every eligible pool, as known before the 1st" },
  { phase: "rule", text: "Rule A: taking the 30 highest advertised APYs" },
  { phase: "model", text: "Model B: predicted yield, net of collapse risk" },
  { phase: "done", text: "30 picked. Opening the results" },
];
const ORDER: Phase[] = ["scan", "rule", "model", "done"];
const KEY = "dp-booted";

/** The opening sequence: the project's own picking story, played once per session on made-up pools while the
 *  dashboard loads underneath. Skippable; never shown when the reader asks for reduced motion. */
export function BootScreen() {
  const [show, setShow] = useState(() => {
    try { return !sessionStorage.getItem(KEY) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
  });
  const [phase, setPhase] = useState<Phase>("scan");
  const [leaving, setLeaving] = useState(false);
  const points = useMemo(() => syntheticField(), []);
  const at = ORDER.indexOf(phase);

  const close = () => {
    try { sessionStorage.setItem(KEY, "1"); } catch { /* private mode: show again next time */ }
    setLeaving(true);
    window.setTimeout(() => setShow(false), 260);
  };
  useEffect(() => { if (phase === "done") { const t = window.setTimeout(close, 650); return () => window.clearTimeout(t); } }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!show) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") close(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!show) return null;

  return (
    <div className={`${s.root} ${leaving ? s.leaving : ""}`} role="status" aria-live="polite" aria-label="Loading the dashboard">
      <div className={s.window}>
        <div className={s.bar}>
          <span>Where To Deposit, Picker 1.0</span>
          <span className={s.barRight}>{String(at + 1).padStart(2, "0")} / 04</span>
        </div>
        <div className={s.field}>
          <PoolField points={points} speed={1.7} onPhase={setPhase} label="Animation: pools are scanned, then rule A and the model each pick 30" />
          <span className={`${s.tag} ${s.tagA} ${at >= 1 ? s.on : ""}`}>■ A, top headline APY</span>
          <span className={`${s.tag} ${s.tagB} ${at >= 2 ? s.on : ""}`}>■ B, the model</span>
        </div>
        <ol className={s.log}>
          {STEPS.map((st, i) => (
            <li key={st.phase} className={i < at ? s.ok : i === at ? s.now : s.wait}>
              <span className={s.mark}>{i < at ? "[ok]" : i === at ? "[..]" : "[  ]"}</span>{st.text}
            </li>
          ))}
        </ol>
        <div className={s.meter} aria-hidden>{ORDER.map((p, i) => <span key={p} className={i <= at ? s.cellOn : s.cell} />)}</div>
      </div>
      <button type="button" className={s.skip} onClick={close}>Skip intro</button>
    </div>
  );
}
