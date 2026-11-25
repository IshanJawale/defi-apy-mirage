import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import s from "./landing.module.css";

let top = 10;

/** A window on the landing page's desktop. On wide screens it can be dragged by its title bar and comes to the
 *  front when touched; on narrow screens the windows simply stack. */
export function DeskWindow({ title, at, width, children, className, meta }: {
  title: string; at: [number, number]; width: string; children: ReactNode; className?: string; meta?: ReactNode;
}) {
  const [off, setOff] = useState<[number, number]>([0, 0]);
  const [z, setZ] = useState(1);
  const drag = useRef<{ x: number; y: number; o: [number, number]; bounds: DOMRect; self: DOMRect } | null>(null);
  const el = useRef<HTMLDivElement>(null);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    setZ(++top);
    if (!window.matchMedia("(min-width: 960px)").matches || !el.current?.parentElement) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, o: off, bounds: el.current.parentElement.getBoundingClientRect(), self: el.current.getBoundingClientRect() };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // keep the whole window inside the desktop
    const dx = Math.min(d.bounds.right - d.self.right, Math.max(d.bounds.left - d.self.left, e.clientX - d.x));
    const dy = Math.min(d.bounds.bottom - d.self.bottom, Math.max(d.bounds.top - d.self.top, e.clientY - d.y));
    setOff([d.o[0] + dx, d.o[1] + dy]);
  };
  const up = () => { drag.current = null; };

  const style = { "--x": at[0] + "%", "--y": at[1] + "px", "--w": width, "--dx": off[0] + "px", "--dy": off[1] + "px", zIndex: z } as CSSProperties;
  return (
    <div ref={el} className={`${s.win} ${className ?? ""}`} style={style} onPointerDown={() => setZ(++top)}>
      <div className={s.winBar} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span>{title}</span>{meta && <span className={s.winMeta}>{meta}</span>}
      </div>
      <div className={s.winBody}>{children}</div>
    </div>
  );
}
