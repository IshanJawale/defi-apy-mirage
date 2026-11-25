import type { CSSProperties, ReactNode } from "react";
import s from "./ui.module.css";

/** Figures as a row of sage plates, butted together. `cols` sets the column count on wide screens. */
export function Ledger({ cols = 3, children, className }: { cols?: number; children: ReactNode; className?: string }) {
  return <div className={`${s.ledger} ${className ?? ""}`} style={{ "--cols": cols, "--cols-md": Math.min(cols, 2) } as CSSProperties} data-ledger>{children}</div>;
}

export type Tone = "up" | "down" | "warn" | "";
/** One figure on a plate. The label sits in a black tab, as a window title would; the plate turns pink under the pointer. */
export function Figure({ label, value, foot, size = "m", tone = "", strong = false, children }: {
  label: ReactNode; value: ReactNode; foot?: ReactNode; size?: "s" | "m" | "l"; tone?: Tone; strong?: boolean; children?: ReactNode;
}) {
  const sz = size === "l" ? s.figL : size === "s" ? s.figS : s.figM;
  return (
    <div className={`plate ${s.ledgerItem} ${strong ? s.strong : ""}`}>
      <div className={s.figLabel}>{label}</div>
      <div className={`${s.figValue} ${sz} ${tone ? s[tone] : ""}`} aria-live="polite">{value}</div>
      {children}
      {foot && <div className={s.figFoot}>{foot}</div>}
    </div>
  );
}

export const toneClass = (t: Tone) => (t ? s[t] : "");
