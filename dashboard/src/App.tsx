import { lazy, Suspense, useEffect, useState } from "react";
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { Ctx, load, useApp, useData, type Index, type Mode } from "./data";
import { Loading, Segmented } from "./components/ui";
import { day } from "./format";

const Overview = lazy(() => import("./pages/Overview"));
const Strategies = lazy(() => import("./pages/Strategies"));
const Months = lazy(() => import("./pages/Months"));
const PoolPage = lazy(() => import("./pages/PoolPage"));
const DataPage = lazy(() => import("./pages/DataPage"));
const Method = lazy(() => import("./pages/Method"));

const NAV = [
  { to: "/", label: "Overview" },
  { to: "/months", label: "Months" },
  { to: "/strategies", label: "Strategies" },
  { to: "/method", label: "Method" },
  { to: "/data", label: "Data" },
];

function TopBar() {
  const { source, setSource, sources, mode, setMode } = useApp();
  const idx = useData<Index>("index.json");
  return (
    <header className="topbar">
      <div className="topbar-in">
        <NavLink to="/" className="wordmark">Where to deposit</NavLink>
        <nav className="tabs" aria-label="Pages">
          {NAV.map(({ to, label }) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `tab ${isActive ? "active" : ""}`}>{label}</NavLink>
          ))}
        </nav>
        <div className="right">
          {idx && (
            <span className="status" title={idx.stamp ? `Lock ${idx.stamp.lock_sha256}` : undefined}>
              {idx.has_holdout && idx.stamp ? `Holdout scored ${day(idx.stamp.scored_at.slice(0, 10))}` : "Holdout not scored yet"}
            </span>
          )}
          {sources.length > 1 && (
            <Segmented label="Data source" options={sources} value={source} onChange={setSource}
              format={(s) => (s === "frozen" ? "Real data" : "Synthetic")} />
          )}
          <button className="icon-btn" aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={mode === "dark" ? "Light mode" : "Dark mode"}
            onClick={() => setMode(mode === "dark" ? "light" : "dark")}>
            {mode === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </div>
    </header>
  );
}

function Body() {
  const loc = useLocation();
  const { source } = useApp();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  const routes = (
    <Suspense fallback={<div className="page"><Loading h={420} /></div>}>
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/months" element={<Months />} />
        <Route path="/months/:date" element={<Months />} />
        <Route path="/strategies" element={<Strategies />} />
        <Route path="/pool/:id" element={<PoolPage />} />
        <Route path="/method" element={<Method />} />
        <Route path="/data" element={<DataPage />} />
        <Route path="/model" element={<Navigate to="/method" replace />} />
        <Route path="/motifs" element={<Navigate to="/method" replace />} />
      </Routes>
    </Suspense>
  );
  // the overview lays out its own hero; every other page sits in the standard column
  return <main key={source}>{loc.pathname === "/" ? routes : <div className="page">{routes}</div>}</main>;
}

export function App() {
  const [sources, setSources] = useState<string[] | null>(null);
  const [source, setSourceState] = useState<string>(() => localStorage.getItem("dp-source") ?? "frozen");
  const [mode, setModeState] = useState<Mode>(() => (localStorage.getItem("dp-theme") as Mode | null)
    ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  useEffect(() => { document.documentElement.dataset.theme = mode; }, [mode]);
  const setMode = (m: Mode) => { localStorage.setItem("dp-theme", m); setModeState(m); };
  useEffect(() => { load<string[]>("sources.json").then((s) => setSources(s ?? [])); }, []);
  useEffect(() => {
    if (sources && sources.length && !sources.includes(source)) setSourceState(sources[0]);
  }, [sources, source]);
  const setSource = (s: string) => { localStorage.setItem("dp-source", s); setSourceState(s); };

  if (sources === null) return <div className="page"><Loading h={400} /></div>;
  if (!sources.length) {
    return (
      <div className="empty" style={{ minHeight: "100vh" }}>
        <div>
          <h2>No exported data yet</h2>
          <p>Run the pipeline, then <code>npm run data</code> in the dashboard folder.</p>
        </div>
      </div>
    );
  }
  return (
    <Ctx.Provider value={{ source, setSource, sources, mode, setMode }}>
      <HashRouter>
        <TopBar />
        <Body />
      </HashRouter>
    </Ctx.Provider>
  );
}
