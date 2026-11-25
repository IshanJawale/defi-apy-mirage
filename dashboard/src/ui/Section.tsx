import type { ReactNode } from "react";
import s from "./ui.module.css";

/** A titled part of a page, drawn as a terminal window: a black title bar naming the part and the pipeline file its
 *  numbers came from, then heading, deck and content. The bar turns pink while the reader is working inside it. */
export function Section({ eyebrow, title, deck, right, children, source, level = 2, strong = false, id, className }: {
  eyebrow?: ReactNode; title?: ReactNode; deck?: ReactNode; right?: ReactNode; children?: ReactNode; source?: string[];
  level?: 2 | 3; strong?: boolean; id?: string; className?: string;
}) {
  const H = level === 2 ? "h2" : "h3";
  const label = eyebrow ?? (level === 3 ? title : null);
  const showTitle = title && !(level === 3 && !eyebrow);
  return (
    <section className={`${s.window} ${level === 3 ? s.windowSub : ""} ${strong ? s.strong : ""} ${className ?? ""}`} id={id}
      aria-labelledby={id && title ? `${id}-h` : undefined}>
      <div className={s.bar}>
        {label ? (showTitle ? <span className={s.barLabel}>{label}</span> : <H id={id ? `${id}-h` : undefined} className={s.barLabel}>{label}</H>) : <span className={s.barLabel} />}
        {source && <span className={s.barSource} title={source.join(" · ")}>{source.join(" · ")}</span>}
        <span className={s.barGlyph} aria-hidden>▫ ×</span>
      </div>
      <div className={s.windowBody}>
        {(showTitle || right || deck) && (
          <header className={s.sectionHead}>
            <div className={s.headText}>
              {showTitle && <H id={id ? `${id}-h` : undefined} className={level === 2 ? s.h2 : s.h3}>{title}</H>}
              {deck && <p className={s.deck}>{deck}</p>}
            </div>
            {right && <div className={s.headRight}>{right}</div>}
          </header>
        )}
        {children}
      </div>
    </section>
  );
}

/** A small mono label, Title Case, as on the reference's form fields. */
export const Eyebrow = ({ children }: { children: ReactNode }) => <span className={s.eyebrow}>{children}</span>;

/** Provenance: which pipeline file a panel's numbers were copied from. */
export const Source = ({ files }: { files: string[] }) => <p className={s.source}>Source: {files.join(", ")}</p>;

/** A page's opening: a huge display title inside crop marks, with a ruled column for the label and the lede. */
export function PageHead({ label, title, lede, children }: { label: ReactNode; title: ReactNode; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className={s.pageHead}>
      <h1 className={s.display}>{title}</h1>
      <div className={s.pageAside}>
        <span className={s.eyebrow}>{label}</span>
        {lede && <p className={s.lede}>{lede}</p>}
        {children}
      </div>
    </header>
  );
}
