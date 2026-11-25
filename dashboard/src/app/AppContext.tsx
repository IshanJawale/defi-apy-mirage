import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { load } from "../data/load";

export type Mode = "dark" | "light";
export type TextSize = "standard" | "large";
export type AppCtx = { source: string; setSource: (s: string) => void; sources: string[]; mode: Mode; setMode: (m: Mode) => void;
  textSize: TextSize; setTextSize: (t: TextSize) => void };
const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside <AppProvider>");
  return c;
}

const KEY_SOURCE = "dp-source", KEY_THEME = "dp-theme", KEY_TEXT = "dp-text";
/** Text size: every type token is in rem, so scaling the root size scales all text (UX4G: let users resize text). */
function applyTextSize(t: TextSize) { document.documentElement.style.fontSize = t === "large" ? "112.5%" : ""; }
function initialTextSize(): TextSize { const t = (localStorage.getItem(KEY_TEXT) as TextSize | null) ?? "standard"; applyTextSize(t); return t; }
/** Apply the theme to <html> synchronously, so components that read CSS variables during render see the new values. */
function applyTheme(m: Mode) { document.documentElement.dataset.theme = m; }
function initialMode(): Mode {
  const saved = localStorage.getItem(KEY_THEME) as Mode | null;
  const m = saved ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  applyTheme(m);
  return m;
}

export type SourcesState = string[] | null;
/** Provides source + theme and resolves sources.json; renders `fallback(sources)` until there is something to show. */
export function AppProvider({ children, fallback }: { children: ReactNode; fallback: (s: SourcesState) => ReactNode }) {
  const [sources, setSources] = useState<SourcesState>(null);
  const [source, setSourceState] = useState(() => localStorage.getItem(KEY_SOURCE) ?? "frozen");
  const [mode, setModeState] = useState<Mode>(initialMode);
  const [textSize, setTextSizeState] = useState<TextSize>(initialTextSize);

  useEffect(() => { load<string[]>("sources.json").then((s) => setSources(s ?? [])); }, []);
  useEffect(() => { if (sources?.length && !sources.includes(source)) setSourceState(sources[0]); }, [sources, source]);

  const setMode = useCallback((m: Mode) => { localStorage.setItem(KEY_THEME, m); applyTheme(m); setModeState(m); }, []);
  const setSource = useCallback((s: string) => { localStorage.setItem(KEY_SOURCE, s); setSourceState(s); }, []);
  const setTextSize = useCallback((t: TextSize) => { localStorage.setItem(KEY_TEXT, t); applyTextSize(t); setTextSizeState(t); }, []);
  const value = useMemo(() => ({ source, setSource, sources: sources ?? [], mode, setMode, textSize, setTextSize }),
    [source, setSource, sources, mode, setMode, textSize, setTextSize]);

  if (!sources?.length || !sources.includes(source)) return <>{fallback(sources)}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const SOURCE_LABEL: Record<string, string> = { frozen: "Real data", synthetic: "Synthetic" };
