import { useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { Maximize2, Minimize2, Minus, Plus, RefreshCw, RotateCcw } from "lucide-react";
import { prefersReducedMotion } from "../charts/core";
import type { StageColors } from "./colors";
import type { Vec3 } from "./axisLayout";
import s from "./stage.module.css";

export type { Vec3 } from "./axisLayout";
/** Below this stage width the axes switch to compact labels. */
export const COMPACT_WIDTH = 560;
export type View = { key: string; label: string; position: Vec3 };
type RigApi = { goTo: (p: Vec3) => void; zoom: (f: number) => void };

/** Inside the canvas: animates camera moves (views, reset, zoom), keeps fog proportional to the viewing distance
 *  so depth reads the same at every zoom, and reports which octant the camera is in (for the axes' back walls). */
function Rig({ api, target, radius, onOctant, minD, maxD, frame }: {
  api: React.RefObject<RigApi | null>; target: Vec3; radius: number; onOctant: (o: Vec3) => void; minD: number; maxD: number; frame: Vec3;
}) {
  const { camera, invalidate, scene } = useThree();
  const controls = useThree((st) => st.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const tween = useRef<{ from: THREE.Vector3; to: THREE.Vector3; t0: number; dur: number } | null>(null);
  const tgt = useRef(new THREE.Vector3(...target)).current;
  const oct = useRef<string>("");

  useEffect(() => {
    api.current = {
      goTo: (p) => {
        const to = new THREE.Vector3(...p);
        if (prefersReducedMotion()) { camera.position.copy(to); controls?.target.copy(tgt); controls?.update(); invalidate(); return; }
        tween.current = { from: camera.position.clone(), to, t0: performance.now(), dur: 650 };
        invalidate();
      },
      zoom: (f) => {
        const off = camera.position.clone().sub(tgt);
        const dist = THREE.MathUtils.clamp(off.length() * f, minD, maxD);
        api.current?.goTo(tgt.clone().add(off.setLength(dist)).toArray() as Vec3);
      },
    };
  }, [api, camera, controls, invalidate, tgt, minD, maxD]);

  // re-frame the current view when the stage's shape changes (first layout, resize, rotation, full screen)
  const frameKey = frame.map((c) => c.toFixed(2)).join(",");
  useEffect(() => { api.current?.goTo(frame); }, [frameKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(() => {
    const tw = tween.current;
    if (tw) {
      const k = Math.min(1, (performance.now() - tw.t0) / tw.dur), e = 1 - Math.pow(1 - k, 3);
      // move along the sphere around the target, not through it
      const a = tw.from.clone().sub(tgt), b = tw.to.clone().sub(tgt);
      const len = THREE.MathUtils.lerp(a.length(), b.length(), e);
      const dir = a.normalize().lerp(b.normalize(), e);
      if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0.001);
      camera.position.copy(tgt.clone().add(dir.setLength(len)));
      camera.lookAt(tgt);
      controls?.target.copy(tgt);
      controls?.update();
      if (k >= 1) tween.current = null; else invalidate();
    }
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      const dist = camera.position.distanceTo(tgt);
      fog.near = Math.max(0.1, dist - radius * 0.3);
      fog.far = dist + radius * 3.2;
    }
    const p = camera.position.clone().sub(tgt);
    const o: Vec3 = [p.x >= 0 ? 1 : -1, p.y >= 0 ? 1 : -1, p.z >= 0 ? 1 : -1];
    const key = o.join(",");
    if (key !== oct.current) { oct.current = key; onOctant(o); }
  });
  return null;
}

/** Draw a frame whenever the stage comes back on screen (rendering is paused while it is off screen). */
function Wake({ visible }: { visible: boolean }) {
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => { if (visible) invalidate(); }, [visible, invalidate]);
  return null;
}

/** The frame every 3D figure lives in: lighting, fog, orbit controls (rotate, zoom, pan), a working toolbar
 *  (reset, zoom, auto-rotate, preset views, fullscreen), and rendering only on demand and only while on screen. */
export function Stage({ children, overlay, corner, views, target = [0, 0, 0], radius, colors, minDistance, maxDistance, label, hint, onOctant, onMiss, onCompact }: {
  children: ReactNode; overlay?: ReactNode; corner?: ReactNode; views: View[]; target?: Vec3; radius: number; colors: StageColors;
  minDistance: number; maxDistance: number; label: string; hint?: string; onOctant: (o: Vec3) => void; onMiss?: () => void;
  onCompact?: (compact: boolean) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const api = useRef<RigApi | null>(null);
  const [view, setView] = useState(views[0].key);
  const [rotate, setRotate] = useState(false);
  const [full, setFull] = useState(false);
  const [visible, setVisible] = useState(true);
  // portrait or narrow stages need the camera further back for the box to fit the width
  const [fit, setFit] = useState(1);
  const scaled = (v: View): Vec3 => v.position.map((c) => c * fit) as Vec3;
  const compactRef = useRef(onCompact);
  compactRef.current = onCompact;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width && height) setFit(Math.min(2.1, Math.max(1, 1.3 / (width / height))));
      if (width) compactRef.current?.(width < COMPACT_WIDTH);
    });
    ro.observe(el);
    const fs = () => setFull(document.fullscreenElement === el);
    document.addEventListener("fullscreenchange", fs);
    return () => { io.disconnect(); ro.disconnect(); document.removeEventListener("fullscreenchange", fs); };
  }, []);

  const go = (v: View) => { setView(v.key); api.current?.goTo(scaled(v)); };
  const toggleFull = () => {
    const el = wrap.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen(); else void el.requestFullscreen?.();
  };
  const fsSupported = typeof document !== "undefined" && !!document.fullscreenEnabled;

  return (
    <div className={s.outer}>
    <div className={s.stage} ref={wrap} role="group" aria-label={label}>
      <div className={s.canvas}>
        <Canvas frameloop={visible ? "demand" : "never"} dpr={[1, 2]} camera={{ position: views[0].position, fov: 36, near: 0.5, far: 400 }}
          onPointerMissed={onMiss} onPointerDown={() => setRotate(false)} gl={{ antialias: true, alpha: true }}>
          <fog attach="fog" args={[colors.bg, 10, 60]} />
          <hemisphereLight args={[colors.bg, colors.edge, 1.15]} />
          <directionalLight position={[8, 16, 10]} intensity={1.35} />
          <directionalLight position={[-10, 4, -8]} intensity={0.35} />
          {children}
          <OrbitControls makeDefault target={target} enableDamping dampingFactor={0.09} autoRotate={rotate} autoRotateSpeed={0.6}
            minDistance={minDistance} maxDistance={maxDistance * fit} enablePan screenSpacePanning />
          <Wake visible={visible} />
          <Rig api={api} target={target} radius={radius} onOctant={onOctant} minD={minDistance} maxD={maxDistance * fit} frame={scaled(views.find((x) => x.key === view) ?? views[0])} />
        </Canvas>
      </div>
      {overlay}
      {corner && <div className={s.corner}>{corner}</div>}
      <div className={s.toolbar} role="toolbar" aria-label="3D view controls">
        <div className={s.group} role="group" aria-label="Viewing angle">
          {views.map((v) => <button key={v.key} type="button" className={s.view} aria-pressed={view === v.key} onClick={() => go(v)} title={`View: ${v.label}`}>{v.label}</button>)}
        </div>
        <div className={s.group}>
          <button type="button" className={s.tool} onClick={() => api.current?.zoom(0.8)} aria-label="Zoom in" title="Zoom in"><Plus size={16} /></button>
          <button type="button" className={s.tool} onClick={() => api.current?.zoom(1.25)} aria-label="Zoom out" title="Zoom out"><Minus size={16} /></button>
          <button type="button" className={s.tool} aria-pressed={rotate} onClick={() => setRotate(!rotate)} aria-label="Auto-rotate" title="Auto-rotate"><RefreshCw size={15} /></button>
          <button type="button" className={s.tool} onClick={() => { setRotate(false); go(views[0]); }} aria-label="Reset view" title="Reset view"><RotateCcw size={15} /></button>
          {fsSupported && <button type="button" className={s.tool} onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"}>
            {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>}
        </div>
      </div>
    </div>
    {hint && <p className={s.hint}>{hint}</p>}
    </div>
  );
}

export const stageCss = s;
