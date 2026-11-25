import { useCallback } from "react";
import { useLocation, useNavigate, type Location } from "react-router-dom";

export type NavState = { background?: Location } | null;

/** Open a pool's drawer over whatever is on screen. The URL becomes /pool/:id, so it can be shared and reloaded;
 *  the page underneath stays mounted, so closing returns to the same month and camera angle. */
export function useOpenPool() {
  const nav = useNavigate();
  const loc = useLocation();
  return useCallback((id: string) => {
    const background = (loc.state as NavState)?.background ?? loc;
    nav(`/pool/${id}`, { state: { background } });
  }, [nav, loc]);
}
