import { useState } from "react";
import { NavLink } from "react-router-dom";
import { Menu, Moon, Sun } from "lucide-react";
import { SOURCE_LABEL, useApp } from "./AppContext";
import { useIndex } from "../data/hooks";
import { day, stamp } from "../domain/format";
import { Button, IconButton, Segmented } from "../ui/controls";
import { Popover } from "../ui/misc";
import { Drawer } from "../ui/Drawer";
import s from "./shell.module.css";

export const SECTIONS = [
  { to: "/verdict", label: "Verdict", end: false },
  { to: "/explore", label: "Explorer", end: false },
  { to: "/robustness", label: "Robustness", end: false },
  { to: "/method", label: "Method", end: false },
] as const;

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      {SECTIONS.map((x) => (
        <NavLink key={x.to} to={x.to} end={x.end} viewTransition onClick={onNavigate}
          className={({ isActive }) => `${s.navLink} ${isActive ? s.active : ""}`}>
          {x.label}
        </NavLink>
      ))}
    </>
  );
}

function ContextControls({ stacked = false }: { stacked?: boolean }) {
  const { source, setSource, sources, mode, setMode, textSize, setTextSize } = useApp();
  const idx = useIndex();
  const st = idx?.stamp;
  const themeLabel = mode === "dark" ? "Switch to light theme" : "Switch to dark theme";
  return (
    <div className={stacked ? s.sheetGroup : s.context}>
      {sources.length > 1 && <Segmented label="Data source" options={sources} value={source} onChange={setSource} format={(x) => SOURCE_LABEL[x] ?? x} />}
      {idx && (st ? (
        <Popover label="Holdout lock details" trigger={<span className={s.stampBtn}><span className={s.led} aria-hidden />Scored {day(st.scored_at.slice(0, 10))}, lock {st.lock_sha256.slice(0, 6)}</span>}>
          <p>The 2025–26 holdout was scored once, with every choice locked beforehand.</p>
          <p>Scored <b>{stamp(st.scored_at)}</b> on data snapshot {st.snapshot_date}.</p>
          <p>Lock SHA-256<br /><code>{st.lock_sha256}</code></p>
          <p>Git commit: {st.git?.commit ?? "none recorded; the lock pins the SHA-256 of every source file instead"}</p>
        </Popover>
      ) : <span className={s.stampBtn}>Holdout not scored yet</span>)}
      <Segmented label="Text size" options={["standard", "large"] as const} value={textSize} onChange={setTextSize}
        format={(t) => (t === "standard" ? <span aria-label="Standard text size">A</span> : <span aria-label="Large text size" className={s.bigA}>A+</span>)} />
      {stacked
        ? <Button onClick={() => setMode(mode === "dark" ? "light" : "dark")}>{mode === "dark" ? <Sun size={15} /> : <Moon size={15} />}{themeLabel}</Button>
        : <IconButton label={themeLabel} onClick={() => setMode(mode === "dark" ? "light" : "dark")}>{mode === "dark" ? <Sun size={15} /> : <Moon size={15} />}</IconButton>}
    </div>
  );
}

export function Masthead() {
  const { source } = useApp();
  const [menu, setMenu] = useState(false);
  return (
    <>
      <header className={s.mast}>
        <div className={s.mastIn}>
          <NavLink to="/" end className={s.word} viewTransition aria-label="Where to deposit, home">
            <span className={s.logo} aria-hidden><span /><span /><span /><span /></span>
            <span className={s.wordMark}>Where To Deposit</span>
            <span className={s.wordSub}>Holdout Test 1.0</span>
          </NavLink>
          <nav className={s.nav} aria-label="Sections"><NavLinks /></nav>
          <ContextControls />
          <span className={s.menuBtn}><Button onClick={() => setMenu(true)} aria-label="Open sections and settings"><Menu size={16} />Sections</Button></span>
        </div>
      </header>
      {source === "synthetic" && (
        <div className={s.synth} role="status"><div className={s.synthIn}><b>Synthetic data.</b> These numbers come from data generated to test the pipeline. They are not findings.</div></div>
      )}
      {menu && (
        <Drawer title="Sections and settings" onClose={() => setMenu(false)}>
          <nav className={s.sheetNav} aria-label="Sections"><NavLinks onNavigate={() => setMenu(false)} /></nav>
          <ContextControls stacked />
        </Drawer>
      )}
    </>
  );
}
