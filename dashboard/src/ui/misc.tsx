import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { NAMES, SHORT, seriesStyle } from "../domain/approaches";
import { Swatch } from "./controls";
import s from "./ui.module.css";

/** An approach as it appears in tables: its line swatch, its name, and its code or blurb. */
export function ApproachKey({ a, sub }: { a: string; sub?: ReactNode }) {
  const st = seriesStyle(a);
  return (
    <span className={s.key}>
      <Swatch color={st.color} dash={st.dash} />
      <span className={s.keyText}>
        <span className={s.keyName}>{NAMES[a]} <span className={s.keyCode}>{SHORT[a]}</span></span>
        {sub && <span className={s.keySub}>{sub}</span>}
      </span>
    </span>
  );
}

/** A click-to-open panel anchored under its trigger. Closes on Escape and on outside click. */
export function Popover({ trigger, label, children }: { trigger: ReactNode; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className={s.popWrap} ref={ref}>
      <button type="button" className={s.btn} aria-expanded={open} aria-controls={id} aria-label={label} onClick={() => setOpen(!open)}>{trigger}</button>
      {open && <div className={s.popover} id={id} role="dialog" aria-label={label}>{children}</div>}
    </div>
  );
}

export function KeyValues({ items }: { items: [ReactNode, ReactNode][] }) {
  return <dl className={s.kv}>{items.map(([k, v], i) => <div key={i} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export const tableCss = { wrap: s.tableWrap, table: s.table, r: s.r, strong: s.strong, muted: s.muted, click: s.clickRow, sort: s.sortBtn, sticky: s.stickyFirst, up: s.up, down: s.down };
