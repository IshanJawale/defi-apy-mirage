import { lazy, Suspense, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useJaccard, useMetrics, useMonthCloud, useMonthly, useMonths, usePools, useShortlists } from "../data/hooks";
import { layerCounts, monthlyIndex, type Layer } from "../data/selectors";
import type { Metrics, MonthInfo } from "../data/types";
import { dateKey, int, month, monthLong, monthShort, monthTick, pts } from "../domain/format";
import { DivergingBars } from "../charts/DivergingBars";
import { Eyebrow, Section } from "../ui/Section";
import { IconButton } from "../ui/controls";
import { EmptyState, Skeleton } from "../ui/states";
import { useOpenPool } from "../app/navigation";
import { Inspector } from "../features/explorer/Inspector";
import { Shortlists } from "../features/explorer/Shortlists";
import type { CloudView } from "../three/OpportunityCloud";
import e from "../features/explorer/explorer.module.css";
import l from "./layout.module.css";

// three.js is only downloaded when a 3D figure is on screen
const OpportunityCloud = lazy(() => import("../three/OpportunityCloud").then((m) => ({ default: m.OpportunityCloud })));
const ALL: Record<Layer, boolean> = { onlyA: true, onlyB: true, both: true, none: true };

export default function Explorer() {
  const info = useMonths(), met = useMetrics();
  if (info === undefined || met === undefined) return <div className={`${l.page} ${l.wide}`}><Skeleton h={140} /><Skeleton h={620} /></div>;
  const list = (met ? (info ?? []).filter((m) => m.period === "holdout") : info ?? []);
  if (!list.length) return <div className={l.page}><EmptyState title="No months exported">Run <code>npm run data</code>.</EmptyState></div>;
  return <MonthView list={list} met={met} />;
}

function MonthView({ list, met }: { list: MonthInfo[]; met: Metrics | null }) {
  const { date } = useParams();
  const nav = useNavigate();
  const openPool = useOpenPool();
  const sel = date && list.some((m) => m.date === date) ? date : list[list.length - 1].date;
  const i = list.findIndex((m) => m.date === sel);
  const go = (d: string) => nav(`/explore/${d}`);

  const cloud = useMonthCloud(sel);
  const pools = usePools();
  const monthly = useMonthly();
  const jac = useJaccard();
  const lists = useShortlists();
  const [view, setView] = useState<CloudView>("picks");
  const [layers, setLayers] = useState(ALL);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [pinnedFor, setPinnedFor] = useState(sel);
  if (pinnedFor !== sel) { setPinnedFor(sel); setPinned(null); setHover(null); } // a new month: forget the old pool

  const rows = cloud ?? [];
  const hasPicks = rows.some((r) => r.rank_A != null || r.rank_B != null);
  const v: CloudView = hasPicks ? view : "outcome";
  const counts = useMemo(() => layerCounts(rows), [rows]);
  const by = useMemo(() => (met ? monthlyIndex(monthly ?? [], met.main_k).get(sel) ?? {} : {}), [monthly, met, sel]);
  const jaccard = jac?.find((r) => dateKey(r.decision_date) === sel)?.jaccard_A_B ?? null;
  const gap = met?.gap_B_minus_A.per_month ?? {};
  const activeIdx = hover ?? pinned;
  const active = activeIdx != null ? rows[activeIdx] ?? null : null;

  return (
    <div className={`${l.page} ${l.wide} ${l.tight}`}>
      <section aria-label="Choose a month" className={e.top}>
        <div className={e.head}>
          <div className={e.headText}>
            <Eyebrow>Explorer, {met ? "held-out months" : "training and validation months"}, {i + 1} of {list.length}</Eyebrow>
            <h1 className={e.monthTitle}>{monthLong(sel)}</h1>
          </div>
          <div className={e.stepper}>
            <IconButton label="Previous month" disabled={i <= 0} onClick={() => go(list[i - 1].date)}><ChevronLeft size={18} /></IconButton>
            <IconButton label="Next month" disabled={i >= list.length - 1} onClick={() => go(list[i + 1].date)}><ChevronRight size={18} /></IconButton>
          </div>
        </div>
        <div className={e.strip}>
          <div className={e.stripBar}><span>Month selector</span><span className={e.stripKey}>{met ? "B − A, APY points per month" : "Eligible pools per month"}</span></div>
          <div className={e.stripBody}>
            <p className={e.stripNote}>
              {met ? "Each bar is one held-out month: how many APY points B's list paid above A's (pink, up) or below it (ink, down). Click a bar, or focus the strip and use ← →."
                : "The holdout has not been scored, so only training and validation months are shown. Bar height is the number of eligible pools."}
            </p>
            <DivergingBars data={list.map((m) => ({ key: m.date, v: met ? gap[m.date] ?? null : m.eligible }))} height={met ? 150 : 120} compact
              yFormat={met ? (x) => pts(x, 0) : int} posColor={met ? undefined : "var(--ink-2)"} selected={sel} onSelect={go} label="Months"
              tickLabel={(k, j) => (k.slice(5, 7) === "01" || j === 0 ? monthTick(k) : list.length <= 24 ? monthShort(k).slice(0, 1) : null)}
              tooltip={(k, val) => ({ title: month(k), rows: [met
                ? { key: "g", label: "B − A", value: `${pts(val, 2)} pts` }
                : { key: "n", label: "Eligible pools", value: int(val) }], note: k === sel ? "Showing this month" : "Click to open" })} />
          </div>
        </div>
      </section>

      <Section eyebrow="Every eligible pool" title={`${rows.length ? rows.length.toLocaleString() : "…"} pools on 1 ${month(sel)}, placed by what was known before the 1st`}
        deck={hasPicks ? `${counts.onlyA + counts.both} pools were in A's list and ${counts.onlyB + counts.both} in B's; they shared ${counts.both}. A takes the far right of the APY axis. Switch the colouring to see what each pool paid next.`
          : "Colour shows what happened in the 30 days after the decision date."}
        source={["panel.parquet · predictions.parquet · shortlists.parquet, via the dashboard export"]}>
        <div className={e.body}>
          {cloud === undefined || !pools ? <Skeleton h="min(72vh, 760px)" label="Loading the 3D view" /> : (
            <Suspense fallback={<Skeleton h="min(72vh, 760px)" label="Loading the 3D view" />}>
              <OpportunityCloud rows={rows} pools={pools} view={v} layers={v === "picks" ? layers : ALL} selected={pinned} monthKey={sel}
                onHover={setHover} onSelect={setPinned} onOpen={openPool} />
            </Suspense>
          )}
          <Inspector date={sel} met={met} by={by} jaccard={jaccard} view={v} setView={setView} hasPicks={hasPicks} layers={layers} setLayers={setLayers}
            counts={counts} active={active} pools={pools ?? []} />
        </div>
      </Section>

      {met && (lists === undefined || !pools ? <Skeleton h={480} /> : lists && <Shortlists all={lists} pools={pools} date={sel} k0={met.main_k} />)}
    </div>
  );
}
