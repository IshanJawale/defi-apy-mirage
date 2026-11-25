import { useEffect, useRef } from "react";

/** One pool on the field: x and y in 0–1 (x = headline APY, y = TVL, both log-scaled), and who picked it. */
export type FieldPoint = { x: number; y: number; a: boolean; b: boolean };
export type Phase = "scan" | "rule" | "model" | "done";

/* The picking story in four beats: every eligible pool is read (a scan line sweeps the field), rule A takes the 30
   highest advertised APYs (white, far right), the model takes its 30 (pink, boxed), then the picture holds.
   Drawn on a 2D canvas: square "pixels" on graphite, re-rendered only while something moves. */
const T_SCAN = 1500, T_RULE = 1300, T_MODEL = 1500, T_HOLD = 2600;
const TOTAL = T_SCAN + T_RULE + T_MODEL;

const css = (name: string, fb: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export function PoolField({ points, loop = false, play = true, replay = 0, onPhase, axes = true, label, speed = 1 }: {
  points: FieldPoint[]; loop?: boolean; play?: boolean; replay?: number; onPhase?: (p: Phase) => void; axes?: boolean; label: string; speed?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const phaseCb = useRef(onPhase);
  phaseCb.current = onPhase;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const C = { none: "#8f8f8a", a: "#f4f4f2", b: css("--pink", "#f386a1"), both: css("--pt-both", "#f2d04b"), ink2: "#b9b9b4" };
    let w = 0, h = 0, raf = 0, start = performance.now(), last: Phase | null = null, stopped = false, shown = reduced || !play ? (reduced ? TOTAL : 0) : 0;

    const size = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const pad = { l: axes ? 34 : 10, r: 14, t: 14, b: axes ? 26 : 10 };
    const px = (x: number) => pad.l + x * (w - pad.l - pad.r);
    const py = (y: number) => h - pad.b - y * (h - pad.t - pad.b);

    const phaseAt = (t: number): Phase => (t < T_SCAN ? "scan" : t < T_SCAN + T_RULE ? "rule" : t < TOTAL ? "model" : "done");

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const scan = ease(t / T_SCAN), rule = ease((t - T_SCAN) / T_RULE), model = ease((t - T_SCAN - T_RULE) / T_MODEL);
      const sx = px(scan);
      if (axes) {
        ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(pad.l - 0.5, pad.t); ctx.lineTo(pad.l - 0.5, h - pad.b + 0.5); ctx.lineTo(w - pad.r, h - pad.b + 0.5); ctx.stroke();
        ctx.fillStyle = C.ink2; ctx.font = "11px 'Fragment Mono', monospace";
        ctx.textAlign = "right"; ctx.fillText("Headline APY →", w - pad.r, h - 8);
        ctx.save(); ctx.translate(13, pad.t); ctx.rotate(-Math.PI / 2); ctx.textAlign = "right"; ctx.fillText("TVL →", 0, 0); ctx.restore();
      }
      // every pool, revealed by the scan line
      for (const p of points) {
        const x = px(p.x), y = py(p.y);
        if (x > sx + 1) continue;
        const near = Math.max(0, 1 - Math.abs(sx - x) / 40) * (scan < 1 ? 1 : 0);
        ctx.globalAlpha = 0.45 + 0.55 * near;
        ctx.fillStyle = near > 0.3 ? "#ffffff" : C.none;
        ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
      // rule A: the highest advertised APYs
      if (rule > 0) for (const p of points) {
        if (!p.a) continue;
        const s = 2 + 3 * rule, x = Math.round(px(p.x)), y = Math.round(py(p.y));
        ctx.fillStyle = p.b && model > 0 ? C.both : C.a;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
      // the model: predicted yield net of collapse risk
      if (model > 0) for (const p of points) {
        if (!p.b) continue;
        const s = 2 + 3 * model, x = Math.round(px(p.x)), y = Math.round(py(p.y));
        ctx.fillStyle = p.a ? C.both : C.b;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
        const box = 5 + 9 * (1 - model) + 4;
        ctx.strokeStyle = C.b; ctx.globalAlpha = 0.35 + 0.65 * model; ctx.lineWidth = 1;
        ctx.strokeRect(x - box / 2 + 0.5, y - box / 2 + 0.5, box, box);
        ctx.globalAlpha = 1;
      }
      // the scan line, with a short trail
      if (scan < 1) {
        const g = ctx.createLinearGradient(sx - 60, 0, sx, 0);
        g.addColorStop(0, "rgba(243,134,161,0)"); g.addColorStop(1, "rgba(243,134,161,0.22)");
        ctx.fillStyle = g; ctx.fillRect(sx - 60, pad.t, 60, h - pad.t - pad.b);
        ctx.fillStyle = C.b; ctx.fillRect(Math.round(sx), pad.t, 1, h - pad.t - pad.b);
      }
    };

    const frame = (now: number) => {
      if (stopped) return;
      let t = (now - start) * speed;
      if (loop && t > TOTAL + T_HOLD) { start = now; t = 0; }
      const ph = phaseAt(t);
      if (ph !== last) { last = ph; phaseCb.current?.(ph); }
      shown = t; draw(t);
      if (loop || t < TOTAL) raf = requestAnimationFrame(frame);
    };

    size();
    const ro = new ResizeObserver(() => { size(); draw(shown); });
    ro.observe(cv);
    if (reduced) { phaseCb.current?.("done"); draw(TOTAL); }
    else if (play) { start = performance.now(); raf = requestAnimationFrame(frame); }
    else draw(0);
    return () => { stopped = true; cancelAnimationFrame(raf); ro.disconnect(); };
  }, [points, loop, play, replay, axes, speed]);

  return <canvas ref={ref} role="img" aria-label={label} style={{ display: "block", width: "100%", height: "100%" }} />;
}

/** A deterministic, made-up field for the loading screen: no data is needed before data has loaded. */
export function syntheticField(n = 900, k = 30): FieldPoint[] {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pts = Array.from({ length: n }, () => {
    const x = Math.min(0.98, Math.max(0.02, 0.38 + 0.16 * (rnd() + rnd() + rnd() - 1.5) * 2 + (rnd() < 0.08 ? 0.3 * rnd() : 0)));
    const y = Math.min(0.97, Math.max(0.03, 0.28 + 0.22 * (rnd() + rnd() - 1) * 2 + 0.25 * rnd()));
    return { x, y, a: false, b: false, risk: rnd() };
  });
  [...pts].sort((p, q) => q.x - p.x).slice(0, k).forEach((p) => { p.a = true; });
  [...pts].sort((p, q) => (q.x * 0.9 + q.y * 0.5 - q.risk * 0.35) - (p.x * 0.9 + p.y * 0.5 - p.risk * 0.35)).slice(0, k).forEach((p) => { p.b = true; });
  return pts.map(({ x, y, a, b }) => ({ x, y, a, b }));
}
