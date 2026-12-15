import { useEffect, useRef } from "react";
import { MOTION, blend, drawRings, type Motion } from "./orbRings";
import type { Phase } from "./useJarvis";

export const PHASE_LABEL: Record<Phase, string> = {
  idle: "Prêt",
  connecting: "Connexion…",
  listening: "À l'écoute",
  hearing: "Je vous écoute…",
  thinking: "Réflexion…",
  speaking: "Jarvis parle",
};

const SIZE = 200;

/** The live sound that moves the rings: the user's voice, or Jarvis's. */
function levelFor(phase: Phase, levels: { mic: number; out: number }): number {
  if (phase === "speaking") return levels.out;
  if (phase === "hearing" || phase === "listening") return levels.mic;
  return 0;
}

export function JarvisOrb({
  phase,
  levels,
  onClick,
}: {
  phase: Phase;
  levels: () => { mic: number; out: number };
  onClick: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = SIZE * dpr;
    el.height = SIZE * dpr;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let motion: Motion = MOTION[phaseRef.current];
    let level = 0;
    let t = 0;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (el.offsetParent === null) return; // a hidden tab: nothing to draw
      t += calm ? dt * 0.25 : dt;
      motion = blend(motion, MOTION[phaseRef.current], Math.min(1, dt * 3));
      level += (levelFor(phaseRef.current, levels()) - level) * Math.min(1, dt * 12);
      drawRings(g, el.width, t, motion, calm ? 0 : level, document.documentElement.classList.contains("dark"));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [levels]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={phase === "idle" ? "Start talking to Jarvis" : "Stop"}
      data-tooltip={phase === "idle" ? "Parler à Jarvis" : "Terminer la conversation"}
      className="group relative grid h-48 w-48 place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40"
    >
      <canvas ref={canvas} className="absolute inset-0 h-full w-full transition-transform duration-300 group-hover:scale-[1.03]" />
      <span className="relative text-xs font-medium tracking-wide text-muted">{PHASE_LABEL[phase]}</span>
    </button>
  );
}
