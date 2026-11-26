import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useIndex, useMetrics, useMonthCloud, useMonths } from "../data/hooks";
import { summaryAt } from "../data/selectors";
import type { CloudRow, Index, Metrics } from "../data/types";
import { apy, day, int, month, pct, pts } from "../domain/format";
import { DeskWindow } from "../features/landing/Desk";
import { PoolField, type FieldPoint, type Phase } from "../features/landing/PoolField";
import { Skeleton } from "../ui/states";
import s from "../features/landing/landing.module.css";

/* Same placement as the 3D cloud (three/cloudScale.ts): headline APY on a log scale clamped to 0.01%–1,000%,
   TVL on a log scale clamped to $1M–$10B. */
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const toField = (r: CloudRow, k: number): FieldPoint => ({
  x: clamp01((Math.log10(Math.min(1000, Math.max(0.01, r.apy_now))) + 2) / 5),
  y: clamp01((Math.log10(Math.min(1e10, Math.max(1e6, r.tvl_now))) - 6) / 4),
  a: r.rank_A != null && r.rank_A <= k, b: r.rank_B != null && r.rank_B <= k,
});

const PHASE_TEXT: Record<Phase, string> = {
  scan: "Reading every eligible pool, as known before the 1st",
  rule: "Rule A takes the 30 highest advertised APYs",
  model: "Model B takes 30 by predicted yield net of collapse risk",
  done: "Both lists picked. Next: what they paid",
};

export default function Landing() {
  const idx = useIndex(), met = useMetrics(), months = useMonths();
  if (idx === undefined || met === undefined || months === undefined) return <div className={s.page}><Skeleton h="70vh" /></div>;
  if (!idx) return null;
  const list = met ? met.holdout_months : (months ?? []).map((m) => m.date);
  const last = list[list.length - 1] ?? null;
  const eligible = (months ?? []).find((m) => m.date === last)?.eligible ?? null;
  return <Body idx={idx} met={met} last={last} eligible={eligible} />;
}

function Body({ idx, met, last, eligible }: { idx: Index; met: Metrics | null; last: string | null; eligible: number | null }) {
  const k = met?.main_k ?? idx.main_k;
  const sk = useMemo(() => (met ? summaryAt(met.summary, k) : {}), [met, k]);
  const g = met?.gap_B_minus_A;
  const B = sk.B, A = sk.A;
  const safer = B && A ? B.collapse_share < A.collapse_share : false;

  return (
    <div className={s.page}>
      {/* ------------------------------------------------------------ hero */}
      <header className={s.hero}>
        <p className={s.intro}>
          <span>Machine Learning for Business Analytics, Plaksha</span>
          <span>A one-time holdout test on DeFi yield pools</span>
        </p>
        <h1 className={s.headline}>Rank Pools By What They Pay, Not What They Promise</h1>
        <p className={s.sub}>
          A treasury can fund {k} DeFi yield pools a month. We compare taking the {k} highest advertised APYs with a model that predicts
          what each pool will actually pay and how likely it is to collapse, on {met ? met.holdout_months.length : "the"} months it never saw.
        </p>
        <nav className={s.ctas} aria-label="Start here">
          <Link to="/verdict" viewTransition className={s.cta}>Read The Verdict</Link>
          <Link to={last ? `/explore/${last}` : "/explore"} viewTransition className={s.cta}>Explore A Month In 3D</Link>
        </nav>
      </header>

      {/* ------------------------------------------------------------ the desktop */}
      <Desktop idx={idx} met={met} last={last} eligible={eligible} k={k} sk={sk} />

      {/* ------------------------------------------------------------ the question */}
      <section className={s.question} aria-labelledby="q-h">
        <h2 id="q-h" className={s.crop}>
          {A?.mean_headline != null
            ? <>The Top {k} Advertised {apy(A.mean_headline, 0)}. They Paid {apy(A.mean_yield, 0)}.</>
            : <>Headline Rates Overstate What Pools Pay</>}
        </h2>
        <div className={s.cols}>
          <div className={s.col}>
            <span className={s.colLabel}>The question</span>
            <p>Thousands of pools advertise a yield. A treasury that can fund only {k} of them picks on the 1st of each month, holds for 30 days, and may use only what was published before that day.</p>
          </div>
          <div className={s.col}>
            <span className={s.colLabel}>Rule A, the naive pick</span>
            <p>Take the {k} highest advertised APYs. Part of a high headline is token rewards that shrink as money arrives, and part is payment for the risk that the pool collapses.</p>
          </div>
          <div className={s.col}>
            <span className={s.colLabel}>Model B</span>
            <p>LightGBM predicts each pool's realised yield and its chance of collapse; B ranks by yield minus λ{met ? ` (${met.selection.lambda})` : ""} times that chance. The features include the shape of the pool's last 30 days, matched to one of 64 recurring motifs.</p>
          </div>
          <div className={s.col}>
            <span className={s.colLabel}>The test</span>
            <p>Every choice was made on the 12 months of 2024 and locked by hash. Then {met ? `${met.holdout_months.length} months, ${month(met.holdout_months[0])} to ${month(last!)}` : "the holdout"} were scored once, by what the pools actually paid.</p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ the result */}
      {met && g && B && A ? (
        <section className={s.result} aria-labelledby="r-h">
          <div className={s.resultIn}>
            <span className={s.resultLabel}>The result, B − A</span>
            <h2 id="r-h" className={s.big}>{pts(g.mean, 1)} APY Points.<br />B Won {g.months_won} Of {g.months} Months.</h2>
            <div className={s.resultFoot}>
              <p>B's picks paid {Math.abs(g.mean).toFixed(2)} percentage points {g.mean >= 0 ? "more" : "less"} APY than A's, averaged over the months: about {Math.abs(g.mean * 30 / 365).toFixed(2)}% of the money per 30-day hold. 95% interval {pts(g.ci95[0], 2)} to {pts(g.ci95[1], 2)}{g.wilcoxon_p != null ? `, Wilcoxon p = ${g.wilcoxon_p.toPrecision(2)}` : ""}.</p>
              <p>{safer ? `B's picks also collapsed less often (${pct(B.collapse_share, 1)} against ${pct(A.collapse_share, 1)}).` : `B is not safer: its picks collapsed ${pct(B.collapse_share, 1)} of the time against ${pct(A.collapse_share, 1)} for A. The gain is in yield, not in risk.`}</p>
              <Link to="/verdict" viewTransition className={s.ctaLight}>See the full verdict</Link>
            </div>
          </div>
        </section>
      ) : (
        <section className={s.result}>
          <div className={s.resultIn}>
            <span className={s.resultLabel}>The result</span>
            <h2 className={s.big}>Not Scored Yet.</h2>
            <div className={s.resultFoot}><p>The holdout is sealed until every choice is locked. Only the 2024 validation year is shown.</p></div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ ways in */}
      <section aria-labelledby="w-h" className={s.ways}>
        <h2 id="w-h" className={s.waysTitle}>Four Ways In</h2>
        <div className={s.cards}>
          <WayCard to="/verdict" title="Verdict" screen={B ? apy(B.mean_yield) : "B vs A"}
            text="The result in one sentence, then what each list paid month by month, what B swapped out of A's list, and every approach side by side." />
          <WayCard to={last ? `/explore/${last}` : "/explore"} title="Explorer" screen={eligible ? int(eligible) : "3D"}
            text="Every eligible pool of a month in 3D, placed only by what was known on the day, coloured by who picked it or what it paid next." />
          <WayCard to="/robustness" title="Robustness" screen="95% CI"
            text="Other list sizes, other measures, the yield–risk dial and two sensitivity runs, each gap with its interval." />
          <WayCard to="/method" title="Method" screen="8 Steps"
            text="From a public API to one locked, once-scored result: the pipeline, the 64 motifs, how λ was chosen, and the data." />
        </div>
      </section>

      {/* ------------------------------------------------------------ kept honest */}
      <section className={s.faq} aria-labelledby="f-h">
        <h2 id="f-h" className={s.crop}>Kept Honest</h2>
        <div className={s.faqList}>
          <Faq q="Could the model see the future?">
            No. Features use only data dated before each decision date. A test scrambles or deletes every later data point and checks that every feature stays bit-identical, and the motif shapes used on the holdout were learned only from data before 1 Jan 2025.
          </Faq>
          <Faq q="Were any choices made after seeing the results?">
            No. The trees, λ{met ? ` = ${met.selection.lambda}` : ""} and the feature set were chosen on the 12 months of 2024 with purged folds, then written into a lock with the SHA-256 of the data and the code. The holdout refuses to run if any of it changed{idx.stamp ? `, and it was scored once, on ${day(idx.stamp.scored_at.slice(0, 10))}` : ""}.
          </Faq>
          <Faq q="Where does the data come from?">
            DefiLlama's free yields API: {int(idx.manifest.pools_listed)} pools listed and {int(idx.manifest.daily_rows)} daily rows, frozen on {day(idx.manifest.snapshot_date)}. Every as-of-today field is dropped at load.
          </Faq>
          {B && A && (
            <Faq q="Does the model take less risk?">
              {safer ? `Somewhat: ${pct(B.collapse_share, 1)} of B's picks collapsed within 30 days, against ${pct(A.collapse_share, 1)} of A's.`
                : `No. ${pct(B.collapse_share, 1)} of B's picks collapsed within 30 days, against ${pct(A.collapse_share, 1)} of A's. B's edge is in which high-yield pools it holds, not in avoiding risk.`}
            </Faq>
          )}
          <Faq q="What are the limits?">
            The pool list holds pools that were alive at the snapshot, so most pools that died earlier are missing. Collapse rates are lower bounds, and a risk-loving rule such as A looks better in this backtest than it would have in reality.
          </Faq>
        </div>
      </section>
    </div>
  );
}

function Desktop({ idx, met, last, eligible, k, sk }: {
  idx: Index; met: Metrics | null; last: string | null; eligible: number | null; k: number; sk: Record<string, { mean_yield: number }>;
}) {
  const cloud = useMonthCloud(last);
  const points = useMemo(() => (cloud ?? []).map((r) => toField(r, k)), [cloud, k]);
  const shared = points.filter((p) => p.a && p.b).length;
  const [phase, setPhase] = useState<Phase>("scan");
  const [play, setPlay] = useState(false);
  const [replay, setReplay] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { // start when the desktop scrolls into view
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setPlay(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section className={s.desk} ref={box} aria-label={`The picking story on ${last ? month(last) : "the latest month"}`}>
      <span className={s.deskTag}>WTD.OS 1.0</span>
      <DeskWindow title={`Picker 1.0, ${last ? month(last) : ""}`} at={[3, 56]} width="58%" className={s.main}
        meta={<button type="button" className={s.replay} onClick={() => { setPlay(true); setReplay((r) => r + 1); }}>Replay</button>}>
        <div className={s.field}>
          {cloud === undefined ? <Skeleton h="100%" label="Loading the month" /> : (
            <PoolField points={points} play={play} replay={replay} onPhase={setPhase}
              label={`Every eligible pool on ${last ? month(last) : "the latest month"} by headline APY and TVL; rule A's ${k} picks in white, the model's in pink, shared picks in yellow`} />
          )}
        </div>
        <div className={s.status} aria-live="polite"><span className={s.caret}>&gt;</span>{PHASE_TEXT[phase]}</div>
        <div className={s.legend}>
          <span><i className={s.kNone} />Not picked</span><span><i className={s.kA} />Only A</span><span><i className={s.kB} />Only B</span><span><i className={s.kBoth} />Both ({shared})</span>
        </div>
      </DeskWindow>
      <DeskWindow title="Rule A" at={[64, 40]} width="31%">
        <div className={s.stat}><span className={s.statKey}>Top {k} by headline APY</span><b>{sk.A ? apy(sk.A.mean_yield) : "Sealed"}</b><span className={s.statFoot}>average APY paid over the 30 days</span></div>
      </DeskWindow>
      <DeskWindow title="Model B" at={[69, 214]} width="28%" className={s.pinkWin}>
        <div className={s.stat}><span className={s.statKey}>Predicted yield, net of risk</span><b>{sk.B ? apy(sk.B.mean_yield) : "Sealed"}</b><span className={s.statFoot}>average APY paid over the 30 days</span></div>
      </DeskWindow>
      <DeskWindow title="Holdout Lock" at={[63, 392]} width="30%">
        <div className={s.lock}>
          {idx.stamp ? <>
            <span>Scored {day(idx.stamp.scored_at.slice(0, 10))}</span>
            <span>SHA-256 {idx.stamp.lock_sha256.slice(0, 16)}…</span>
            <span>{met ? `${met.holdout_months.length} months, scored once` : "Not scored yet"}</span>
          </> : <span>The holdout is sealed until the choices are locked.</span>}
        </div>
      </DeskWindow>
      <DeskWindow title="Eligible" at={[5, 470]} width="19%">
        <div className={s.stat}><b>{eligible != null ? int(eligible) : "…"}</b><span className={s.statFoot}>pools on 1 {last ? month(last) : ""}</span></div>
      </DeskWindow>
      <p className={s.deskHint}>Drag the windows by their title bars.</p>
    </section>
  );
}

function WayCard({ to, title, screen, text }: { to: string; title: string; screen: string; text: string }) {
  return (
    <Link to={to} viewTransition className={s.card}>
      <span className={s.cardScreen}>
        <span className={s.cardBar}>{title}</span>
        <span className={s.cardBig}>{screen}</span>
      </span>
      <span className={s.cardText}>{text}</span>
      <span className={s.cardGo}>Open {title}</span>
    </Link>
  );
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className={s.q}>
      <summary><span>{q}</span><span className={s.qIcon} aria-hidden /></summary>
      <p>{children}</p>
    </details>
  );
}
