import { useEffect, useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import s from "./stage.module.css";

/* DOM labels pinned to 3D points. The labels are ordinary React elements in an overlay beside the <Canvas>
   (so React owns their lifecycle); a projector inside the Canvas moves them on every rendered frame. This replaces
   drei's <Html>, whose separate React roots throw on unmount under React 19. */

export type Anchor = { key: string; pos: [number, number, number]; node: ReactNode; align?: "center" | "above" | "right" | "left" | "below" };
type Slot = { pos: THREE.Vector3; el: HTMLDivElement | null };

function Projector({ slots }: { slots: React.RefObject<Map<string, Slot>> }) {
  const { camera, size, invalidate } = useThree();
  const v = useRef(new THREE.Vector3()).current;
  useEffect(() => { invalidate(); }); // labels changed: draw one frame so they get placed
  useFrame(() => {
    slots.current.forEach((sl) => {
      if (!sl.el) return;
      v.copy(sl.pos).project(camera);
      const x = ((v.x + 1) / 2) * size.width, y = ((1 - v.y) / 2) * size.height;
      sl.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      sl.el.style.visibility = v.z < 1 ? "visible" : "hidden";
    });
  });
  return null;
}

export function useAnchors(anchors: Anchor[]) {
  const slots = useRef(new Map<string, Slot>());
  const live = new Set(anchors.map((a) => a.key));
  for (const k of [...slots.current.keys()]) if (!live.has(k)) slots.current.delete(k);
  for (const a of anchors) {
    const sl = slots.current.get(a.key) ?? { pos: new THREE.Vector3(), el: null };
    sl.pos.set(...a.pos);
    slots.current.set(a.key, sl);
  }
  const overlay = (
    <div className={s.anchors} aria-hidden>
      {anchors.map((a) => (
        <div key={a.key} className={s.anchor} style={{ visibility: "hidden" }}
          ref={(el) => { const sl = slots.current.get(a.key); if (sl) sl.el = el; }}>
          <div className={`${s.anchorIn} ${s[a.align ?? "center"]}`}>{a.node}</div>
        </div>
      ))}
    </div>
  );
  return { overlay, projector: <Projector slots={slots} /> };
}
