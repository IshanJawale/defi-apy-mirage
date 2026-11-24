import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, Sparkles } from "lucide-react";
import { rows, useApp, useData, usePools, type CloudRow, type Columnar, type Index } from "../data";
import { OpportunityCloud, type CloudMode } from "../three/OpportunityCloud";
import { Card, Loading, Segmented } from "./ui";
import { month } from "../format";

/** The 3D opportunity cloud for one month, with the picks / outcomes toggle. */
export function CloudCard({ date, title, compact = false }: { date: string; title?: string; compact?: boolean }) {
  const { source } = useApp();
  const mode = "dark" as const; // the 3D instruments always sit on deep water
  const nav = useNavigate();
  const idx = useData<Index>("index.json");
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
    <Card title={title ?? `Every eligible pool in ${month(date)}`} flush
      sub={hasPicks
        ? `${data.length.toLocaleString()} pools, placed only by what was known before ${month(date)}. A chases the far right of the APY axis; B picked ${nB - both} pools that A ignored.`
        : `${data.length.toLocaleString()} pools, placed only by what was known on the decision date. Colour shows what happened next.`}
      right={
        <>
          {hasPicks && (
            <Segmented options={["picks", "outcome"] as CloudMode[]} value={view} onChange={setView}
              format={(o) => (o === "picks" ? <><Sparkles size={13} /> Picks</> : <><Eye size={13} /> Reveal outcomes</>)} />
          )}
        </>
      }
      source={["data/work/<source>/panel.parquet", "reports/tables/predictions.parquet", "reports/tables/shortlists.parquet"]} plain>
      <div>
        <div className="stage" style={{ height: compact ? 440 : 540 }}>
          {raw === undefined || !pools ? <Loading h={compact ? 440 : 540} /> : (
            <OpportunityCloud key={`${source}-${date}`} rows={data} pools={pools} mode={mode} view={v} showA={show.A} showB={show.B}
              onPick={(id) => id && nav(`/pool/${id}`)} />
          )}
          <div className="stage-legend" style={{ top: 14, bottom: "auto" }}>
            {v === "picks" ? (
              <>
                <button className={`chip ${show.A ? "on" : ""}`} onClick={() => setShow((s) => ({ ...s, A: !s.A }))}>
                  <span className="dotk" style={{ background: "var(--d-A)" }} />Only A, {nA - both}</button>
                <button className={`chip ${show.B ? "on" : ""}`} onClick={() => setShow((s) => ({ ...s, B: !s.B }))}>
                  <span className="dotk" style={{ background: "var(--d-B)" }} />Only B, {nB - both}</button>
                <span><span className="dotk" style={{ background: "var(--deep-ink)" }} />Both, {both}</span>
                <span><span className="dotk" style={{ background: "#557285" }} />Not picked</span>
              </>
            ) : (
              <>
                <span><span className="dotk" style={{ background: "#0ca30c" }} />Paid at least the month's median, no collapse</span>
                <span><span className="dotk" style={{ background: "#e66767" }} />Collapsed within 30 days</span>
                <span><span className="dotk" style={{ background: "#557285" }} />Neither</span>
                <span>Larger means it paid more</span>
              </>
            )}
          </div>
          <div className="stage-hint">Drag to turn, scroll to zoom, click a pool to open it</div>
        </div>
      </div>
      {idx && !idx.has_holdout && !compact && (
        <div className="small" style={{ marginTop: 10 }}>
          Picks appear here once the holdout has been scored; before that only training and validation months are shown.
        </div>
      )}
    </Card>
  );
}
