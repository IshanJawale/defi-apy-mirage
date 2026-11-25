import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import s from "./Drawer.module.css";

/** A modal side sheet. Traps focus while open, closes on Escape or on the scrim, restores focus on close. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onClose = () => close.current();
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const f = panel.current.querySelectorAll<HTMLElement>("button, [href], input, select, [tabindex]:not([tabindex='-1'])");
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = prevOverflow; before?.focus?.(); };
  }, []);
  return (
    <div className={s.root}>
      <div className={s.scrim} onClick={onClose} aria-hidden />
      <div className={s.panel} role="dialog" aria-modal="true" aria-label={title} ref={panel} tabIndex={-1}>
        <div className={s.bar}>
          <span className={s.barTitle}>{title}</span>
          <button type="button" className={s.close} onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className={s.scroll}>{children}</div>
      </div>
    </div>
  );
}
