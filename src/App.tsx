import { lazy, Suspense, useEffect, useState } from "react";
import { HashRouter, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Ctx, load, useApp, useData, type Index, type Mode } from "./data";
import { Loading, Segmented } from "./components/ui";

const Overview = lazy(() => import("./pages/Overview"));
const Strategies = lazy(() => import("./pages/Strategies"));
const Months = lazy(() => import("./pages/Months"));
const PoolPage = lazy(() => import("./pages/PoolPage"));
const Model = lazy(() => import("./pages/Model"));
const Motifs = lazy(() => import("./pages/Motifs"));
const DataPage = lazy(() => import("./pages/DataPage"));
const Method = lazy(() => import("./pages/Method"));

const NAV = [
  { to: "/", label: "Overview" },
  { to: "/strategies", label: "Strategies" },
  { to: "/months", label: "Months" },
  { to: "/model", label: "Model selection" },
  { to: "/motifs", label: "Motifs" },
  { to: "/method", label: "Method" },
  { to: "/data", label: "Data" },
];

/** The mark: an advertised level and the lower level actually paid. */
function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
      <defs><linearGradient id="mk" x1="0" x2="1"><stop offset="0" stopColor="#22d3ee" /><stop offset="1" stopColor="#3b82f6" /></linearGradient></defs>
      <rect x="0.5" y="0.5" width="25" height="25" rx="8" fill="#24222f" stroke="rgba(255,255,255,0.18)" />
      <path d="M6 9.5h14" stroke="#a3a3b3" strokeWidth="2" strokeLinecap="round" />
      <path d="M6 16.5h9" stroke="url(#mk)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

function TopBar() {
  const { source, setSource, sources } = useApp();
  const idx = useData<Index>("index.json");
  return (
    <header className="topbar">
      <div className="topbar-in">
        <NavLink to="/" className="wordmark"><Mark />Where to deposit</NavLink>
        <nav className="tabs" aria-label="Pages">
          {NAV.map(({ to, label }) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => `tab ${isActive ? "active" : ""}`}>{label}</NavLink>
          ))}
        </nav>
        <div className="right">
          {idx && (
            <span className="status" title={idx.stamp ? `Holdout scored ${idx.stamp.scored_at}, lock ${idx.stamp.lock_sha256}` : undefined}>
              {idx.has_holdout ? <><span className="live" />Holdout scored</> : "Holdout sealed"}
            </span>
          )}
          {sources.length > 1 && (
            <Segmented label="Data source" options={sources} value={source} onChange={setSource}
              format={(s) => (s === "frozen" ? "Real data" : "Synthetic")} />
          )}
        </div>
      </div>
    </header>
  );
}

function Body() {
  const loc = useLocation();
  const { source } = useApp();
  const routes = (
    <Suspense fallback={<div className="page"><Loading h={420} /></div>}>
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/strategies" element={<Strategies />} />
        <Route path="/months" element={<Months />} />
        <Route path="/months/:date" element={<Months />} />
        <Route path="/pool/:id" element={<PoolPage />} />
        <Route path="/model" element={<Model />} />
        <Route path="/motifs" element={<Motifs />} />
        <Route path="/data" element={<DataPage />} />
        <Route path="/method" element={<Method />} />
      </Routes>
    </Suspense>
  );
  // the overview owns its full-bleed hero band; every other page sits in the standard column
  return <main key={source}>{loc.pathname === "/" ? routes : <div className="page">{routes}</div>}</main>;
}

export function App() {
  const [sources, setSources] = useState<string[] | null>(null);
  const [source, setSourceState] = useState<string>(() => localStorage.getItem("dp-source") ?? "frozen");
  const mode: Mode = "dark"; // the design system is dark by construction (aurora hero, glass chrome)
  useEffect(() => { load<string[]>("sources.json").then((s) => setSources(s ?? [])); }, []);
  useEffect(() => {
    if (sources && sources.length && !sources.includes(source)) setSourceState(sources[0]);
  }, [sources, source]);
  useEffect(() => { document.documentElement.dataset.theme = "dark"; }, []);
  const setSource = (s: string) => { localStorage.setItem("dp-source", s); setSourceState(s); };
  const setMode = (_m: Mode) => {};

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
