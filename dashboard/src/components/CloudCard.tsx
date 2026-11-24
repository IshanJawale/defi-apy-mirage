import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { rows, useApp, useData, usePools, type CloudRow, type Columnar } from "../data";
import { OpportunityCloud, type CloudMode } from "../three/OpportunityCloud";
import { Card, Loading, Segmented } from "./ui";
import { month } from "../format";

/** Every eligible pool of one month in 3D, on the page itself (no box). Picks first; outcomes on request. */
export function CloudCard({ date, title, level = 2 }: { date: string; title?: string; level?: 2 | 3 }) {
  const { source, mode } = useApp();
  const nav = useNavigate();
  const raw = useData<Columnar>(`months/${date}.json`);
  const pools = usePools();
  const data = useMemo(() => rows<CloudRow>(raw), [raw]);
  const hasPicks = data.some((r) => r.rank_A != null || r.rank_B != null);
  const [view, setView] = useState<CloudMode>("picks");
  const [show, setShow] = useState({ A: true, B: true });
  const nA = data.filter((r) => r.rank_A != null).length, nB = data.filter((r) => r.rank_B != null).length;
  const both = data.filter((r) => r.rank_A != null && r.rank_B != null).length;
  const v = hasPicks ? view : "outcome";
  return (
    <Card level={level} title={title ?? `Every eligible pool, ${month(date)}`}
      sub={hasPicks
        ? `${data.length.toLocaleString()} pools, each placed only by what was known before the 1st. A takes the far right of the APY axis. B kept ${both} of A's picks and swapped in ${nB - both} that A ignored.`
        : `${data.length.toLocaleString()} pools, each placed only by what was known on the decision date. Colour shows what happened next.`}
      right={hasPicks && (
        <Segmented label="Colour pools by" options={["picks", "outcome"] as CloudMode[]} value={view} onChange={setView}
          format={(o) => (o === "picks" ? "Who picked it" : "What it paid next")} />
      )}
      source={["panel.parquet, predictions.parquet and shortlists.parquet, via the dashboard export"]}>
      <div className="stage">
        {raw === undefined || !pools ? <Loading h={560} /> : (
          <OpportunityCloud key={`${source}-${date}`} rows={data} pools={pools} mode={mode} view={v} showA={show.A} showB={show.B}
            onPick={(id) => id && nav(`/pool/${id}`)} />
        )}
        <div className="stage-legend">
          {v === "picks" ? (
            <>
              <button className={`chip ${show.A ? "on" : ""}`} onClick={() => setShow((s) => ({ ...s, A: !s.A }))}>
                <span className="dotk" style={{ background: "var(--s-A)" }} />Only A ({nA - both})</button>
              <button className={`chip ${show.B ? "on" : ""}`} onClick={() => setShow((s) => ({ ...s, B: !s.B }))}>
                <span className="dotk" style={{ background: "var(--s-B)" }} />Only B ({nB - both})</button>
              <span><span className="dotk" style={{ background: "var(--pt-both)" }} />Both ({both})</span>
              <span><span className="dotk" style={{ background: "var(--pt-none)" }} />Not picked</span>
            </>
          ) : (
            <>
              <span><span className="dotk" style={{ background: "var(--pt-good)" }} />Paid at least the month's median without collapsing</span>
              <span><span className="dotk" style={{ background: "var(--pt-bad)" }} />Collapsed within 30 days</span>
              <span><span className="dotk" style={{ background: "var(--pt-none)" }} />Neither</span>
              <span style={{ color: "var(--slate)" }}>Bigger paid more</span>
            </>
          )}
        </div>
        <div className="stage-hint">Drag to turn. Scroll to zoom. Click a pool to open it.</div>
      </div>
    </Card>
  );
}
