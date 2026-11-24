import { useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/* DOM labels pinned to 3D points. The labels are ordinary React elements in an overlay beside the <Canvas>
   (so React owns their lifecycle); a projector inside the Canvas moves them every frame. This replaces drei's
   <Html>, whose separate React roots throw on unmount under React 19. */

export type Anchor = { key: string; pos: [number, number, number]; node: ReactNode; align?: "center" | "above" | "right" };
type Slot = { pos: THREE.Vector3; el: HTMLDivElement | null };

function Projector({ slots }: { slots: React.RefObject<Map<string, Slot>> }) {
  const { camera, size } = useThree();
  const v = useRef(new THREE.Vector3()).current;
  useFrame(() => {
    slots.current.forEach((s) => {
      if (!s.el) return;
      v.copy(s.pos).project(camera);
      const x = ((v.x + 1) / 2) * size.width, y = ((1 - v.y) / 2) * size.height;
      s.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      s.el.style.visibility = v.z < 1 ? "visible" : "hidden";
    });
  });
  return null;
}

export function useAnchors(anchors: Anchor[]) {
  const slots = useRef(new Map<string, Slot>());
  const live = new Set(anchors.map((a) => a.key));
  for (const k of [...slots.current.keys()]) if (!live.has(k)) slots.current.delete(k);
  for (const a of anchors) {
    const s = slots.current.get(a.key) ?? { pos: new THREE.Vector3(), el: null };
    s.pos.set(...a.pos);
    slots.current.set(a.key, s);
  }
  const overlay = (
    <div className="anchors">
      {anchors.map((a) => (
        <div key={a.key} className="anchor" style={{ visibility: "hidden" }}
          ref={(el) => { const s = slots.current.get(a.key); if (s) s.el = el; }}>
          <div className={`anchor-in ${a.align ?? "center"}`}>{a.node}</div>
        </div>
      ))}
    </div>
  );
  return { overlay, projector: <Projector slots={slots} /> };
}
