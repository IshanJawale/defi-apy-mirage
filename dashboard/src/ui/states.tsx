import { Component, type ReactNode } from "react";
import { useApp } from "../app/AppContext";
import s from "./ui.module.css";

export function Skeleton({ h = 240, label = "Loading" }: { h?: number | string; label?: string }) {
  return <div className={s.skeleton} style={{ height: h }} role="status" aria-label={label} />;
}

export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return <div className={s.state}><div><h2>{title}</h2>{children && <p>{children}</p>}</div></div>;
}

export function Notice({ tone = "info", title, children }: { tone?: "warn" | "down" | "info"; title?: ReactNode; children?: ReactNode }) {
  return (
    <p className={`${s.notice} ${s[tone]}`} role={tone === "info" ? undefined : "status"}>
      {title && <b>{title} </b>}{children}
    </p>
  );
}

export function HoldoutLocked() {
  return (
    <Notice tone="info" title="The 2025–26 holdout has not been scored.">
      It is scored once, after the choices are locked; until then nothing dated on or after 1 Jan 2025 is shown. To score it, review
      {" "}<code>reports/selection.json</code>, run <code>python -m picker.evaluate lock</code>, then <code>python run_all.py</code> and <code>npm run data</code>.
    </Notice>
  );
}

/** Catches a render error in one route so the rest of the app keeps working. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <EmptyState title="This view could not be drawn">
        {this.state.error.message}. The rest of the dashboard still works; try another section or reload.
      </EmptyState>
    );
  }
}

/** True while showing synthetic data: those numbers are a plumbing check, not findings. */
export const useIsSynthetic = () => useApp().source === "synthetic";
