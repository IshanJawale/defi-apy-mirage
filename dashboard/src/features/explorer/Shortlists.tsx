import { useMemo, useState } from "react";
import { ArrowDown } from "lucide-react";
import type { ListRow, Pool } from "../../data/types";
import { listSizes, listsFor } from "../../data/selectors";
import { color, MODELS, NAMES, ORDER, SHORT, seriesStyle } from "../../domain/approaches";
import { apy, month, pts, tone } from "../../domain/format";
import { Segmented, ToggleGroup } from "../../ui/controls";
import { Section } from "../../ui/Section";
import { tableCss as t } from "../../ui/misc";
import { useOpenPool } from "../../app/navigation";
import e from "./explorer.module.css";

type Sort = "rank" | "paid" | "adv";
const SORTS: Record<Sort, { label: string; cmp: (a: ListRow, b: ListRow) => number }> = {
  rank: { label: "Rank", cmp: (a, b) => a.rank - b.rank },
  paid: { label: "Paid", cmp: (a, b) => (b.y_yield ?? -Infinity) - (a.y_yield ?? -Infinity) },
  adv: { label: "Advertised", cmp: (a, b) => b.apy_now - a.apy_now },
};

/** The month's lists side by side: what each approach picked, what it expected or was promised, and what it paid. */
export function Shortlists({ all, pools, date, k0 }: { all: ListRow[]; pools: Pool[]; date: string; k0: number }) {
  const openPool = useOpenPool();
  const ks = useMemo(() => listSizes(all), [all]);
  const [k, setK] = useState(k0);
  const [sort, setSort] = useState<Sort>("rank");
  const { by, inA, inB } = useMemo(() => listsFor(all, date, k), [all, date, k]);
  const present = ORDER.filter((a) => by[a]?.length);
  const [shown, setShown] = useState<string[]>(["B", "A", "C"]);
  const visible = present.filter((a) => shown.includes(a));

  return (
    <Section eyebrow="The lists" title={`What each approach picked for ${month(date)}`}
      deck="Advertised is the headline APY the day before the 1st; expected is the model's prediction; paid is what the pool actually paid over the next 30 days. Click a pool to open its history."
      right={<>
        <Segmented label="List size" options={ks} value={k} onChange={setK} format={(v) => `Top ${v}`} />
        <Segmented label="Sort" showLabel options={Object.keys(SORTS) as Sort[]} value={sort} onChange={setSort} format={(s) => SORTS[s].label} />
      </>}
      source={["reports/tables/shortlists.parquet"]}>
      <ToggleGroup label="Lists shown" options={present} value={shown} onChange={setShown} color={color} dash={(a) => seriesStyle(a).dash} format={(a) => NAMES[a]} />
      <div className={e.lists}>
        {visible.map((a) => {
          const lst = [...by[a]].sort(SORTS[sort].cmp);
          const model = MODELS.has(a);
          const nCol = lst.filter((r) => r.y_collapse).length;
          return (
            <div key={a} className={e.list}>
              <div className={e.listHead} style={{ borderTopColor: color(a) }}>
                <span className={e.listName}>{NAMES[a]} <span className={t.muted}>{SHORT[a]}</span></span>
                <span className={e.listMeta}>{nCol} of {lst.length} collapsed</span>
              </div>
              <div className={`${e.listScroll} ${t.wrap}`}>
                <table className={t.table}>
                  <thead><tr>
                    <th>#</th><th>Pool</th>
                    <th className={t.r}>{model ? "Expected" : "Advertised"}{sort === "adv" && <ArrowDown size={11} />}</th>
                    <th className={t.r}>Paid{sort === "paid" && <ArrowDown size={11} />}</th>
                  </tr></thead>
                  <tbody>
                    {lst.map((r) => {
                      const p = pools[r.p];
                      const also = [a !== "A" && inA.has(r.p) && "A", a !== "B" && inB.has(r.p) && "B"].filter(Boolean).join(", ");
                      const open = () => p && openPool(p.pool_id);
                      return (
                        <tr key={r.p} className={t.click} onClick={open} tabIndex={0} onKeyDown={(ev) => { if (ev.key === "Enter") open(); }}
                          aria-label={`${p?.symbol ?? "pool"}, rank ${r.rank}: open history`}>
                          <td className={e.rank}>{r.rank}</td>
                          <td className={e.poolCell}>
                            <span className={e.poolName}>{p?.symbol ?? "?"}</span>
                            <span className={e.poolSub}>{p?.project} · {p?.chain}{also ? ` · also in ${also}` : ""}</span>
                          </td>
                          <td className={`${t.r} ${e.num}`}>{model ? apy(r.yhat) : apy(r.apy_now)}{model && <span className={e.sub}>adv. {apy(r.apy_now)}</span>}</td>
                          <td className={`${t.r} ${e.num}`}>
                            <span className={`${t.strong} ${r.y_collapse ? e.collapsed : ""}`}>{apy(r.y_yield)}</span>
                            {r.y_collapse ? <span className={`${e.sub} ${e.collapsed}`}>× collapsed</span>
                              : r.y_yield != null && <span className={`${e.sub} ${tone(r.y_yield - r.apy_now) === "up" ? t.up : ""}`} title="Paid minus advertised, APY points">{pts(r.y_yield - r.apy_now)}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
