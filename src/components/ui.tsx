import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Lock, XCircle } from "lucide-react";
import { hashColor } from "../theme";
import { useApp } from "../data";

/** A titled block. `plain` sits on the page under a hairline (charts); otherwise a paper panel (tables, lists). */
export function Card({ title, sub, right, children, className = "", flush = false, plain = false, source }: {
  title?: ReactNode; sub?: ReactNode; right?: ReactNode; children?: ReactNode; className?: string; flush?: boolean; plain?: boolean; source?: string[];
}) {
  return (
    <section className={`${plain ? "section plain" : `panel ${flush ? "flush" : ""}`} ${className}`}>
      {(title || right) && (
        <div className="section-head">
          <div>
            {title && <h3>{title}</h3>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {right && <div className="right">{right}</div>}
        </div>
      )}
      {children}
      {source && <Source files={source} />}
    </section>
  );
}

export function Source({ files }: { files: string[]; pad?: boolean }) {
  return <div className="source">From {files.join(", ")}</div>;
}

export function Stat({ label, value, foot, delta, big = false, info }: {
  label: ReactNode; value: ReactNode; foot?: ReactNode; delta?: { text: string; tone: string }; big?: boolean; info?: string;
}) {
  return (
    <div className="stat" title={info}>
      <div className="stat-label">{label}</div>
      <div className={big ? "hero-value num" : "stat-value num"}>{value}</div>
      {(delta || foot) && (
        <div className="stat-foot" style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
          {delta && <span className={`delta ${delta.tone}`}>{delta.text}</span>}
          {foot}
        </div>
      )}
    </div>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange, format, label }: {
  options: readonly T[]; value: T; onChange: (v: T) => void; format?: (v: T) => ReactNode; label?: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o)} aria-pressed={o === value} className={o === value ? "on" : ""} onClick={() => onChange(o)}>
          {format ? format(o) : String(o)}
        </button>
      ))}
    </div>
  );
}

export function Chips({ options, value, onChange, color, format }: {
  options: string[]; value: string[]; onChange: (v: string[]) => void; color?: (o: string) => string; format?: (o: string) => ReactNode;
}) {
  return (
    <div className="chips">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} className={`chip ${on ? "on" : ""}`} aria-pressed={on}
            onClick={() => onChange(on ? (value.length > 1 ? value.filter((v) => v !== o) : value) : [...value, o])}>
            {color && <span className="swatch" style={{ background: color(o) }} />}
            {format ? format(o) : o}
          </button>
        );
      })}
    </div>
  );
}

export function Banner({ tone, title, children }: { tone: "warn" | "up" | "down" | "info"; title?: ReactNode; children?: ReactNode }) {
  const Icon = { warn: AlertTriangle, up: CheckCircle2, down: XCircle, info: Info }[tone];
  const color = { warn: "#c98500", up: "var(--up)", down: "var(--down)", info: "var(--focus)" }[tone];
  return (
    <div className={`note-line ${tone}`} role={tone === "down" || tone === "warn" ? "status" : undefined}>
      <Icon size={17} color={color} />
      <div>{title && <b>{title} </b>}{children}</div>
    </div>
  );
}

export function SyntheticBanner() {
  const { source } = useApp();
  if (source !== "synthetic") return null;
  return <Banner tone="warn" title="Synthetic data.">These numbers come from data generated to test the pipeline. They are not findings.</Banner>;
}

export function HoldoutLocked() {
  return (
    <div className="note-line info">
      <Lock size={17} color="var(--focus)" />
      <div>
        <b>The 2025–26 holdout is still sealed.</b> It is scored once, after the choices are locked, and until then nothing dated
        on or after 1 Jan 2025 is shown here. To score it, review <code>reports/selection.json</code>, run
        {" "}<code>python -m picker.evaluate lock</code>, then <code>python run_all.py</code> and <code>npm run data</code>.
      </div>
    </div>
  );
}

export function Avatar({ text, seed, size = 30 }: { text: string; seed: string; size?: number }) {
  const t = (text || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() || "?";
  return <div className="avatar" aria-hidden style={{ background: hashColor(seed), width: size, height: size, fontSize: size * 0.34 }}>{t}</div>;
}

export function Loading({ h = 260 }: { h?: number }) {
  return <div className="skeleton" style={{ height: h }} aria-label="Loading" />;
}

/** Track an element's width for responsive SVG charts. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}
