import { useEffect, useRef } from "react";
import { Pause, Play, VolumeX, type LucideIcon } from "lucide-react";
import { blend, drawOrb, motionFor, type Motion } from "./orbRings";
import { jarvis, type Phase } from "./jarvisStore";

export const PHASE_LABEL: Record<Phase, string> = {
  idle: "Prêt",
  connecting: "Connexion…",
  listening: "À l'écoute",
  hearing: "Je vous écoute…",
  thinking: "Réflexion…",
  speaking: "Jarvis parle",
  paused: "En pause",
};

export interface OrbAction {
  label: string;
  Icon: LucideIcon;
  run: () => void;
}

/** The one thing worth doing right now, shown in the orb's heart on hover. */
export function centerAction(phase: Phase): OrbAction | null {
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

/** The live sound that moves the wave: the user's voice, or Jarvis's. */
function levelFor(phase: Phase, levels: { mic: number; out: number }): number {
  if (phase === "speaking") return levels.out;
  if (phase === "hearing" || phase === "listening") return levels.mic;
  return 0;
}

/** What the orb says in its middle: a tool at work reads as work, not listening. */
export function orbLabel(phase: Phase, working: boolean): string {
  return working && (phase === "listening" || phase === "thinking") ? "Au travail…" : PHASE_LABEL[phase];
}

function useOrbCanvas(
  phase: Phase,
  working: boolean,
  watching: boolean,
  levels: () => { mic: number; out: number },
  size: number,
  glass: boolean,
) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ phase, working, watching });
  state.current = { phase, working, watching };

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = el.height = Math.round(size * dpr);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let motion: Motion = motionFor(state.current.phase, state.current.working, state.current.watching);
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
      const { phase, working, watching } = state.current;
      motion = blend(motion, motionFor(phase, working, watching), Math.min(1, dt * 3));
      level += (levelFor(phase, levels()) - level) * Math.min(1, dt * 12);
      drawOrb(g, el.width, t, motion, calm ? 0 : level, document.documentElement.classList.contains("dark"), glass);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [levels, size, glass]);

  return canvas;
}

/**
 * Jarvis's orb, the same at every size (the Jarvis section and the mini orb):
 * a wave that follows the voice, with the action that fits the moment in its
 * heart on hover. A click elsewhere on it runs `onClick`.
 */
export function JarvisOrb({
  phase,
  working = false,
  levels,
  onClick,
  size = 192,
  label = true,
  glass = true,
  hint,
  ignoreClick,
  onHold,
  caption,
  pinAction = false,
  watching = false,
  heart,
}: {
  phase: Phase;
  /** A tool is running for Jarvis (Precursor at work), whatever the phase. */
  working?: boolean;
  levels: () => { mic: number; out: number };
  onClick: () => void;
  /** CSS pixels; the drawing scales to it. */
  size?: number;
  /** Show the phase in the middle (too small to read on the mini orb). */
  label?: boolean;
  /** The frosted disc behind the wave (the mini orb floats without one). */
  glass?: boolean;
  hint: string;
  /** True when a click is the end of a drag, to be ignored. */
  ignoreClick?: () => boolean;
  /** Push to talk: pressing the orb holds the microphone open, instead of a click. */
  onHold?: (down: boolean) => void;
  /** Replaces the phase in the middle (push to talk says how to talk). */
  caption?: string;
  /**
   * Keep the heart's action (pause, resume) on screen on a narrow screen, where
   * there is no hover and the dock leaves its own button out to save width.
   */
  pinAction?: boolean;
  /** The wake word is listened for: idle or paused, the orb keeps a calm wave. */
  watching?: boolean;
  /** The action in the heart, instead of the phase's (null: none). */
  heart?: OrbAction | null;
}) {
  const canvas = useOrbCanvas(phase, working, watching, levels, size, glass);
  // Push to talk: the whole orb is pressed to talk; pause and stop stay below it.
  const action = heart !== undefined ? heart : onHold ? null : centerAction(phase);
  const button = Math.round(Math.min(size * 0.5, 60));
  const clicked = (run: () => void) => () => {
    if (!ignoreClick?.()) run();
  };
  // Push to talk: while the orb is held, nothing on the page can be selected.
  const release = useRef<(() => void) | null>(null);
  const up = () => {
    release.current?.();
    release.current = null;
    onHold?.(false);
  };
  useEffect(() => () => release.current?.(), []);

  return (
    <div style={{ width: size, height: size }} className="jarvis-orb group/orb relative shrink-0">
      <button
        type="button"
        onClick={onHold ? undefined : clicked(onClick)}
        onPointerDown={
          onHold
            ? (e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                release.current?.();
                release.current = holdSelection();
                onHold(true);
              }
            : undefined
        }
        onPointerUp={onHold ? up : undefined}
        onPointerCancel={onHold ? up : undefined}
        // A long press on a phone opens the text menu or starts a selection.
        onContextMenu={onHold ? (e) => e.preventDefault() : undefined}
        aria-label={hint}
        data-tooltip={hint}
        className={`absolute inset-0 grid place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 ${
          onHold ? "touch-none select-none [-webkit-touch-callout:none]" : ""
        }`}
      >
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
        {label && (
          <span
            // Inside the ring: a longer label wraps on two centred lines instead of overflowing.
            style={{ maxWidth: Math.round(size * 0.42) }}
            className={`relative text-balance text-center text-xs leading-tight font-medium tracking-wide text-muted transition-opacity duration-150 ${
              action ? "group-hover/orb:opacity-0" : ""
            }`}
          >
            {caption ?? orbLabel(phase, working)}
          </span>
        )}
      </button>
      {action && (
        <button
          type="button"
          aria-label={action.label}
          data-tooltip={action.label}
          onClick={clicked(action.run)}
          style={{ width: button, height: button }}
          className={`absolute inset-0 m-auto grid scale-75 place-items-center ${pinAction ? "max-sm:scale-100! max-sm:opacity-100!" : ""} rounded-full bg-white/80 text-violet-700 opacity-0 shadow-[inset_0_0_0_1px_rgb(124_58_237/0.35)] backdrop-blur-md transition duration-150 group-hover/orb:scale-100 group-hover/orb:opacity-100 focus-visible:scale-100 focus-visible:opacity-100 dark:bg-[rgb(24_26_33/0.72)] dark:text-violet-300 dark:shadow-[inset_0_0_0_1px_rgb(167_139_250/0.45)]`}
        >
          <action.Icon
            size={Math.round(button * 0.46)}
            strokeWidth={2.4}
            fill={action.Icon === Play ? "currentColor" : "none"}
          />
        </button>
      )}
    </div>
  );
}

/**
 * Hold the page still while the orb is pressed: on a phone a long press starts
 * a text selection that follows the finger into the answers. Returns the undo.
 */
function holdSelection(): () => void {
  const style = document.documentElement.style;
  const before = [style.userSelect, style.webkitUserSelect];
  style.userSelect = style.webkitUserSelect = "none";
  window.getSelection()?.removeAllRanges();
  return () => {
    [style.userSelect, style.webkitUserSelect] = before;
  };
}
