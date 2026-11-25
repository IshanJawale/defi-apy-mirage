import { NavLink, Route, Routes } from "react-router-dom";
import { PageHead } from "../ui/Section";
import { Pipeline } from "../features/method/Pipeline";
import { MotifsPart } from "../features/method/Motifs";
import { SelectionPart } from "../features/method/SelectionPart";
import { DataPart } from "../features/method/DataPart";
import m from "../features/method/method.module.css";
import l from "./layout.module.css";

const PARTS = [
  { to: "/method", idx: "4.1", label: "Pipeline", end: true },
  { to: "/method/motifs", idx: "4.2", label: "Motifs", end: false },
  { to: "/method/selection", idx: "4.3", label: "Selection", end: false },
  { to: "/method/data", idx: "4.4", label: "Data", end: false },
];

export default function Method() {
  return (
    <div className={l.page}>
      <PageHead label="Method, Four Parts" title="How It Was Made, And Kept Honest"
        lede="Eight steps turn a public API into one result that was scored exactly once. Most of them are bookkeeping that stops the future leaking into the past." />
      <div className={m.layout}>
        <nav className={m.subnav} aria-label="Method parts">
          {PARTS.map((p) => (
            <NavLink key={p.to} to={p.to} end={p.end} viewTransition className={({ isActive }) => `${m.subLink} ${isActive ? m.active : ""}`}>
              <span className={m.subIdx}>{p.idx}</span>{p.label}
            </NavLink>
          ))}
        </nav>
        <div className={m.content}>
          <Routes>
            <Route index element={<Pipeline />} />
            <Route path="motifs" element={<MotifsPart />} />
            <Route path="selection" element={<SelectionPart />} />
            <Route path="data" element={<DataPart />} />
            <Route path="*" element={<Pipeline />} />
          </Routes>
        </div>
      </div>
    </div>
  );
}
