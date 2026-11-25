import { useEffect, useMemo, useState } from "react";
import type { Columnar } from "./types";
import { useApp } from "../app/AppContext";

/* Static JSON under ./data/<source>/, fetched once per path and cached for the session. */
const cache = new Map<string, Promise<unknown>>();
export function load<T>(path: string): Promise<T | null> {
  if (!cache.has(path)) {
    cache.set(path, fetch(`./data/${path}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return cache.get(path) as Promise<T | null>;
}

/** Load a file of the current source. `undefined` while loading, `null` if the file does not exist. */
export function useData<T>(file: string | null): T | null | undefined {
  const { source } = useApp();
  const path = file ? `${source}/${file}` : null;
  const [state, setState] = useState<{ path: string | null; value: T | null | undefined }>({ path, value: undefined });
  useEffect(() => {
    let live = true;
    if (!path) { setState({ path, value: null }); return; }
    setState((s) => (s.path === path ? s : { path, value: undefined }));
    load<T>(path).then((v) => { if (live) setState({ path, value: v }); });
    return () => { live = false; };
  }, [path]);
  return state.path === path ? state.value : undefined;
}

/** Decode the exporter's column-oriented tables into row objects. */
export function rows<T = Record<string, unknown>>(c: Columnar | null | undefined): T[] {
  if (!c) return [];
  return c.rows.map((r) => Object.fromEntries(c.cols.map((k, i) => [k, r[i]])) as T);
}

/** A columnar file decoded once per load. Keeps the loading/missing distinction of useData. */
export function useRows<T>(file: string | null): T[] | null | undefined {
  const c = useData<Columnar>(file);
  return useMemo(() => (c === undefined ? undefined : c === null ? null : rows<T>(c)), [c]);
}
