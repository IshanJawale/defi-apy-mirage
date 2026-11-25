import type { ButtonHTMLAttributes, ReactNode } from "react";
import s from "./ui.module.css";

/** Mutually exclusive options as text tabs with an underline. */
export function Segmented<T extends string | number>({ options, value, onChange, format, label, showLabel = false }: {
  options: readonly T[]; value: T; onChange: (v: T) => void; format?: (v: T) => ReactNode; label: string; showLabel?: boolean;
}) {
  return (
    <div className={s.seg} role="group" aria-label={label}>
      {showLabel && <span className={s.segLabel} aria-hidden>{label}</span>}
      {options.map((o) => (
        <button key={String(o)} type="button" className={s.segBtn} aria-pressed={o === value} onClick={() => onChange(o)}>
          {format ? format(o) : String(o)}
        </button>
      ))}
    </div>
  );
}

/** Multi-select legend toggles. At least one option always stays on. */
export function ToggleGroup({ options, value, onChange, color, dash, format, count, label }: {
  options: readonly string[]; value: readonly string[]; onChange: (v: string[]) => void; label: string;
  color?: (o: string) => string; dash?: (o: string) => string | undefined; format?: (o: string) => ReactNode; count?: (o: string) => ReactNode;
}) {
  return (
    <div className={s.toggles} role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" className={s.toggle} aria-pressed={on}
            onClick={() => onChange(on ? (value.length > 1 ? value.filter((v) => v !== o) : [...value]) : [...value, o])}>
            {color && <Swatch color={color(o)} dash={dash?.(o)} />}
            {format ? format(o) : o}
            {count && <span className={s.count}>{count(o)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A legend swatch drawn as a short line with the series' own dash pattern, so identity never rests on colour alone. */
export function Swatch({ color, dash }: { color: string; dash?: string }) {
  return (
    <svg width="18" height="6" aria-hidden className={s.swatchSvg}>
      <line x1="1" x2="17" y1="3" y2="3" stroke={color} strokeWidth="3" strokeDasharray={dash ? dash.split(" ").map((v) => +v * 0.7).join(" ") : undefined} strokeLinecap="butt" />
    </svg>
  );
}
export const Dot = ({ color }: { color: string }) => <span className={s.dot} style={{ background: color }} aria-hidden />;

/** Button styling for elements that are links (navigation should be an <a>, not a <button>). */
export const btnClass = (variant: "default" | "primary" = "default") => `${s.btn} ${variant === "primary" ? s.primary : ""}`;

type BtnProps =ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "link" };
export function Button({ variant = "default", className, ...p }: BtnProps) {
  return <button type="button" {...p} className={`${s.btn} ${variant !== "default" ? s[variant] : ""} ${className ?? ""}`} />;
}
export function IconButton({ label, children, pressed, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; pressed?: boolean }) {
  return <button type="button" {...p} className={s.iconBtn} aria-label={label} title={label} aria-pressed={pressed}>{children}</button>;
}

export function Slider({ value, min, max, onChange, label, valueText }: {
  value: number; min: number; max: number; onChange: (v: number) => void; label: string; valueText?: string;
}) {
  return <input className={s.slider} type="range" min={min} max={max} step={1} value={value} aria-label={label} aria-valuetext={valueText}
    onChange={(e) => onChange(+e.target.value)} />;
}

export function Tag({ children, tone }: { children: ReactNode; tone?: "up" | "down" }) {
  return <span className={`${s.tag} ${tone ? s[tone] : ""}`}>{children}</span>;
}
