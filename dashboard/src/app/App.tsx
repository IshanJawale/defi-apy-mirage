import { lazy, Suspense, useCallback, useEffect } from "react";
import { createHashRouter, matchPath, Navigate, Route, RouterProvider, Routes, useLocation, useNavigate, useParams, type Location } from "react-router-dom";
import { AppProvider, useApp } from "./AppContext";
import { Masthead } from "./Masthead";
import { BootScreen } from "./BootScreen";
import type { NavState } from "./navigation";
import { EmptyState, ErrorBoundary, Skeleton } from "../ui/states";
import { useIndex } from "../data/hooks";
import { day } from "../domain/format";
import layout from "../pages/layout.module.css";
import s from "./shell.module.css";
import ui from "../ui/ui.module.css";

const Landing = lazy(() => import("../pages/Landing"));
const Verdict = lazy(() => import("../pages/Verdict"));
const Explorer = lazy(() => import("../pages/Explorer"));
const Robustness = lazy(() => import("../pages/Robustness"));
const Method = lazy(() => import("../pages/Method"));
const PoolDrawer = lazy(() => import("../features/pool/PoolDrawer"));


function RedirectMonth() {
  const { date } = useParams();
  return <Navigate to={date ? `/explore/${date}` : "/explore"} replace />;
}

function PageSkeleton() {
  return <div className={layout.page}><Skeleton h={56} /><Skeleton h={420} /></div>;
}

function Footer() {
  const idx = useIndex();
  if (!idx) return null;
  return (
    <footer className={s.foot}>
      <div className={s.footIn}>
        <p className={s.footBig}>Scored Once.<br />Read Many Times.</p>
        <div className={s.sys}>
          <div className={s.sysBar}>Where To Deposit</div>
          <div className={s.sysBody}>
            <span>{idx.label}, DefiLlama yields API</span>
            <span>Snapshot {day(idx.manifest.snapshot_date)}, exported {idx.exported_at.slice(0, 10)}</span>
            <span>Every number is copied from the pipeline's files; none is computed here.</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

function Shell() {
  const loc = useLocation();
  const nav = useNavigate();
  const { source } = useApp();
  const pool = matchPath("/pool/:id", loc.pathname);
  const bg = (loc.state as NavState)?.background;
  const main: Partial<Location> | string = pool ? (bg ?? "/explore") : loc;
  const mainPath = typeof main === "string" ? main : main.pathname;
  useEffect(() => { window.scrollTo(0, 0); }, [mainPath]);
  const close = useCallback(() => { if (bg) nav(-1); else nav("/explore", { replace: true }); }, [bg, nav]);

  return (
    <>
      <a href="#main" className={ui.skip} onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to main content</a>
      <Masthead />
      <main key={source} id="main" tabIndex={-1} className={s.main}>
        <ErrorBoundary resetKey={mainPath}>
          <Suspense fallback={<PageSkeleton />}>
            <Routes location={main}>
              <Route path="/" element={<Landing />} />
              <Route path="/verdict" element={<Verdict />} />
              
              <Route path="/explore/:date?" element={<Explorer />} />
              <Route path="/robustness" element={<Robustness />} />
              <Route path="/method/*" element={<Method />} />
              <Route path="/months" element={<Navigate to="/explore" replace />} />
              <Route path="/months/:date" element={<RedirectMonth />} />
              <Route path="/strategies" element={<Navigate to="/robustness" replace />} />
              <Route path="/data" element={<Navigate to="/method/data" replace />} />
              <Route path="/model" element={<Navigate to="/method/motifs" replace />} />
              <Route path="/motifs" element={<Navigate to="/method/motifs" replace />} />
              <Route path="*" element={<div className={layout.page}><EmptyState title="Nothing here">That address is not part of the dashboard.</EmptyState></div>} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      {pool && (
        <ErrorBoundary resetKey={loc.pathname}>
          <Suspense fallback={null}><PoolDrawer key={`${source}-${pool.params.id}`} id={pool.params.id!} onClose={close} /></Suspense>
        </ErrorBoundary>
      )}
      <Footer />
    </>
  );
}

const router = createHashRouter([{ path: "*", element: <Shell /> }]);

export function App() {
  return (
    <>
      <BootScreen />
      <AppProvider fallback={(sources) => sources === null
        ? <PageSkeleton />
        : <div className={layout.page}><EmptyState title="No exported data yet">Run the pipeline, then <code>npm run data</code> in the dashboard folder.</EmptyState></div>}>
        <RouterProvider router={router} />
      </AppProvider>
    </>
  );
}
