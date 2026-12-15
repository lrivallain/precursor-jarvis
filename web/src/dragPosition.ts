/**
 * Where a small floating thing sits: dragged by the user, remembered, and
 * always fully on screen (the window may have shrunk since).
 */

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

export interface Point {
  x: number;
  y: number;
}

/** Past this many pixels, a press is a drag, not a click. */
export const DRAG_SLOP = 4;
const MARGIN = 8;

export function clampPosition(pos: Point, size: number, viewport: { width: number; height: number }): Point {
  const maxX = Math.max(MARGIN, viewport.width - size - MARGIN);
  const maxY = Math.max(MARGIN, viewport.height - size - MARGIN);
  return { x: Math.min(Math.max(pos.x, MARGIN), maxX), y: Math.min(Math.max(pos.y, MARGIN), maxY) };
}

export function readPosition(raw: string | null): Point | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<Point>;
    return typeof p.x === "number" && typeof p.y === "number" ? { x: p.x, y: p.y } : null;
  } catch {
    return null;
  }
}

function viewport() {
  return { width: window.innerWidth, height: window.innerHeight };
}

/**
 * A draggable position stored under `key`, starting at `initial(viewport)`.
 * `moved()` tells a click handler whether the press it ends was a drag.
 */
export function useDragPosition(key: string, size: number, initial: (vp: { width: number; height: number }) => Point) {
  const [pos, setPos] = useState<Point>(() =>
    clampPosition(readPosition(localStorage.getItem(key)) ?? initial(viewport()), size, viewport()),
  );
  const posRef = useRef(pos);
  posRef.current = pos;
  const dragged = useRef(false);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onResize = () => setPos((p) => clampPosition(p, size, viewport()));
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      stop.current?.();
    };
  }, [size]);

  // The pointer leaves a small target at once: follow it on the window, not
  // the element, until the button is released.
  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      stop.current?.();
      const start = { x: e.clientX, y: e.clientY };
      const origin = posRef.current;
      let moving = false;
      let last = origin;
      dragged.current = false;
      const move = (ev: globalThis.PointerEvent) => {
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        if (!moving && Math.hypot(dx, dy) < DRAG_SLOP) return;
        moving = true;
        last = clampPosition({ x: origin.x + dx, y: origin.y + dy }, size, viewport());
        setPos(last);
      };
      const up = () => {
        stop.current?.();
        if (!moving) return;
        dragged.current = true;
        localStorage.setItem(key, JSON.stringify(last));
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
      stop.current = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        stop.current = null;
      };
    },
    [key, size],
  );

  /** Whether the click being handled ends a drag (then it should do nothing). */
  const moved = useCallback(() => {
    const was = dragged.current;
    dragged.current = false;
    return was;
  }, []);

  return { pos, moved, handlers: { onPointerDown } };
}
