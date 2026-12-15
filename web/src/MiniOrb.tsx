import { useEffect, useRef } from "react";
import { Pause, Play, VolumeX, type LucideIcon } from "lucide-react";
import type { OverlayHost } from "@precursor/host";
import { useDragPosition } from "./dragPosition";
import { PHASE_LABEL } from "./JarvisOrb";
import { jarvis, type Phase } from "./jarvisStore";
import { PLUGIN_ID } from "./ids";
import { drawMini, onToneColor, toneColor, toneOf, type Tone } from "./miniOrbDraw";
import { TOOL_LABEL } from "./toolLabels";
import { useJarvis } from "./useJarvis";

const SIZE = 52;

interface Action {
  label: string;
  Icon: LucideIcon;
  run: () => void;
}

/** The one thing worth doing right now, shown in the orb's heart on hover. */
export function centerAction(phase: Phase): Action | null {
  switch (phase) {
    case "speaking":
      return { label: "Couper la parole", Icon: VolumeX, run: () => jarvis.interrupt() };
    case "paused":
      return { label: "Reprendre l'écoute", Icon: Play, run: () => jarvis.setListening(true) };
    case "listening":
    case "hearing":
    case "thinking":
      return { label: "Mettre en pause", Icon: Pause, run: () => jarvis.setListening(false) };
    default:
      return null;
  }
}

const isDark = () => document.documentElement.classList.contains("dark");

/** Animate the drawing; it reads the latest state through a ref, not re-renders. */
function useMiniCanvas(state: { tone: Tone; glyph: boolean }, shown: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = el.height = Math.round(SIZE * dpr);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let level = 0;
    let t = 0;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      t += calm ? dt * 0.2 : dt;
      const { tone, glyph } = latest.current;
      const levels = jarvis.levels();
      const target = tone === "speak" ? levels.out : tone === "listen" ? levels.mic : 0;
      level += (target - level) * Math.min(1, dt * 14);
      drawMini(g, el.width, SIZE, { t, tone, level: calm ? 0 : level, glyph, dark: isDark() });
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [shown]);

  return canvas;
}

/**
 * Jarvis while the user is elsewhere in the app: one small orb whose colour
 * and glyph say what Jarvis is doing (green bars: it listens, violet bars: it
 * talks, a spinning arc: it works, amber: paused). Draggable anywhere (it
 * remembers where), starting left of the app's quick actions button.
 * Hovering shows the action that fits in its heart; a click elsewhere on it
 * goes back to the Jarvis section.
 */
export function MiniOrb({ host }: { host: OverlayHost }) {
  const { phase, live, transcript } = useJarvis();
  const { pos, moved, handlers } = useDragPosition("precursor.jarvis.miniOrb", SIZE, (vp) => ({
    x: vp.width - SIZE - 96,
    y: vp.height - SIZE - 24,
  }));
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;
  const tone = toneOf(phase, tool !== null);
  const Glyph = phase === "paused" ? Pause : tool?.Icon;
  const shown = live !== null && host.activeSection !== PLUGIN_ID;
  const canvas = useMiniCanvas({ tone, glyph: Glyph !== undefined }, shown);
  if (!shown) return null;

  const dark = isDark();
  const color = toneColor(tone, dark);
  const status = tool ? tool.running : PHASE_LABEL[phase];
  const action = centerAction(phase);
  return (
    <div
      {...handlers}
      style={{ left: pos.x, top: pos.y, width: SIZE, height: SIZE }}
      data-phase={phase}
      className="jarvis-mini group/mini fixed z-40 touch-none select-none"
    >
      <button
        type="button"
        aria-label={`Jarvis : ${status}. Revenir à Jarvis`}
        data-tooltip={`${status}\nCliquer pour revenir à Jarvis, glisser pour déplacer`}
        onClick={() => {
          if (!moved()) host.openSection(PLUGIN_ID);
        }}
        className="absolute inset-0 rounded-full border border-border bg-surface shadow-[0_6px_18px_rgb(0_0_0/0.18),0_1px_3px_rgb(0_0_0/0.12)] focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50 dark:shadow-[0_6px_18px_rgb(0_0_0/0.5),0_1px_3px_rgb(0_0_0/0.4)]"
      >
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
        {Glyph && (
          <span
            style={{ color }}
            className="absolute inset-0 grid place-items-center transition-opacity duration-150 group-hover/mini:opacity-0"
          >
            <Glyph size={17} strokeWidth={2.4} />
          </span>
        )}
      </button>
      {action && (
        <button
          type="button"
          aria-label={action.label}
          data-tooltip={action.label}
          onClick={() => {
            if (!moved()) action.run();
          }}
          style={{ background: color, color: onToneColor(dark) }}
          className="absolute inset-0 m-auto grid h-[34px] w-[34px] scale-75 place-items-center rounded-full opacity-0 shadow-sm transition duration-150 group-hover/mini:scale-100 group-hover/mini:opacity-100 focus-visible:scale-100 focus-visible:opacity-100"
        >
          <action.Icon size={16} strokeWidth={2.4} fill={action.Icon === Play ? "currentColor" : "none"} />
        </button>
      )}
    </div>
  );
}
