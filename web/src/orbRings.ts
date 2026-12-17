/**
 * The orb's drawing, the same for the big orb and the mini orb: one wave in
 * violet, cyan and magenta, on a disc of frosted glass or on nothing. Its gradient turns, its
 * shape follows the voice, an arc turns while Jarvis works, and it fades to
 * grey while paused. Geometry is in units of a 200-unit square, so it scales
 * to any size. Pure apart from the canvas context.
 */

import type { Phase } from "./jarvisStore";

export interface Motion {
  /** How far the wave wanders from round, in units. */
  wobble: number;
  /** How fast the gradient turns. */
  spin: number;
  /** Line opacity. */
  alpha: number;
  /** How much the live sound level adds to the wobble. */
  react: number;
  /** How engaged Jarvis looks, 0 to 1; below 0.35 the colours fade to grey. */
  glow: number;
}

/** The more Jarvis is engaged, the more the wave moves and the brighter it is. */
export const MOTION: Record<Phase, Motion> = {
  idle: { wobble: 0.6, spin: 0.05, alpha: 0.6, react: 0, glow: 0.35 },
  connecting: { wobble: 2, spin: 1.4, alpha: 0.7, react: 0, glow: 0.4 },
  listening: { wobble: 3, spin: 0.2, alpha: 0.85, react: 16, glow: 0.55 },
  hearing: { wobble: 6, spin: 0.4, alpha: 0.95, react: 36, glow: 0.9 },
  thinking: { wobble: 6, spin: 1.7, alpha: 0.9, react: 0, glow: 0.85 },
  speaking: { wobble: 8, spin: 0.55, alpha: 1, react: 42, glow: 1 },
  // Live but not listening: still, grey, nothing reacts to the mic.
  paused: { wobble: 0.3, spin: 0.02, alpha: 0.45, react: 0, glow: 0.1 },
};

/**
 * Nothing live (or paused) but the wake word is listened for: a calm, slow
 * wave that keeps its colours, unlike the grey stillness of idle and paused.
 */
export const WATCHING: Motion = { wobble: 1.6, spin: 0.12, alpha: 0.75, react: 0, glow: 0.42 };

/**
 * The motion to aim for. While a tool runs Jarvis is back to listening (or
 * even talking) but Precursor is still at work: the wave keeps reacting to the
 * voice, and turns and glows like thinking, so the work arc shows.
 */
export function motionFor(phase: Phase, working: boolean, watching = false): Motion {
  if (watching && (phase === "idle" || phase === "paused")) return WATCHING;
  const base = MOTION[phase];
  if (!working || phase === "paused" || phase === "idle") return base;
  return { ...base, spin: Math.max(base.spin, MOTION.thinking.spin), glow: Math.max(base.glow, MOTION.thinking.glow) };
}

/** Blend two motions, so a phase change eases in instead of jumping. */
export function blend(a: Motion, b: Motion, t: number): Motion {
  const out = { ...a };
  for (const key of Object.keys(a) as (keyof Motion)[]) out[key] = a[key] + (b[key] - a[key]) * t;
  return out;
}

/** How far the colours fade to grey: fully while paused, not at all while engaged. */
export function fade(motion: Motion): number {
  return Math.min(1, Math.max(0, (0.35 - motion.glow) / 0.25));
}

/** Opacity of the arc that turns while Jarvis works (thinking and connecting spin fast). */
export function workArc(motion: Motion): number {
  return Math.min(1, Math.max(0, motion.spin - 0.6));
}

/** The wave's radius at angle `a` and time `t`: a slow, smooth blob. */
export function blobRadius(radius: number, seed: number, a: number, t: number, wobble: number): number {
  return (
    radius +
    wobble *
      (0.55 * Math.sin(2 * a + t * 0.9 + seed) +
        0.3 * Math.sin(3 * a - t * 1.3 + seed * 2) +
        0.15 * Math.sin(5 * a + t * 1.7 + seed * 3))
  );
}

/** Violet, cyan, magenta. */
const PALETTE = {
  dark: [
    [167, 139, 250],
    [103, 232, 249],
    [232, 121, 249],
  ],
  light: [
    [124, 58, 237],
    [8, 145, 178],
    [192, 38, 211],
  ],
};
const GREY = [128, 128, 140];
const STEPS = 90;

function tint(rgb: number[], grey: number): string {
  return rgb.map((v, i) => Math.round(v + (GREY[i] - v) * grey * 0.6)).join(",");
}

function wave(g: CanvasRenderingContext2D, radius: number, seed: number, t: number, wobble: number) {
  g.beginPath();
  for (let k = 0; k <= STEPS; k++) {
    const a = (k / STEPS) * Math.PI * 2;
    const r = blobRadius(radius, seed, a, t, wobble);
    if (k === 0) g.moveTo(r * Math.cos(a), r * Math.sin(a));
    else g.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  g.closePath();
}

function glass(g: CanvasRenderingContext2D, dark: boolean) {
  g.beginPath();
  g.arc(0, 0, 94, 0, Math.PI * 2);
  g.fillStyle = dark ? "rgba(22,24,31,0.55)" : "rgba(255,255,255,0.6)";
  g.fill();
  g.lineWidth = 1.2;
  g.strokeStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)";
  g.stroke();
}

/** Draw one frame; `size` is the canvas side in device pixels. */
export function drawOrb(
  g: CanvasRenderingContext2D,
  size: number,
  t: number,
  motion: Motion,
  level: number,
  dark: boolean,
  /** Draw the frosted disc behind the wave. */
  glassy = true,
): void {
  const grey = fade(motion);
  const [violet, cyan, magenta] = (dark ? PALETTE.dark : PALETTE.light).map((c) => tint(c, grey));
  const alpha = motion.alpha;
  const scale = size / 200;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, size, size);
  g.setTransform(scale, 0, 0, scale, size / 2, size / 2);
  g.lineCap = "round";
  if (glassy) glass(g, dark);

  const radius = 62 + level * 10;
  const wobble = motion.wobble * 0.8 + motion.react * level * 0.75;
  const sweep = g.createConicGradient?.(t * motion.spin * 1.5, 0, 0);
  if (sweep) {
    sweep.addColorStop(0, `rgba(${violet},${alpha})`);
    sweep.addColorStop(0.33, `rgba(${cyan},${alpha})`);
    sweep.addColorStop(0.66, `rgba(${magenta},${alpha})`);
    sweep.addColorStop(1, `rgba(${violet},${alpha})`);
  }
  wave(g, radius, 0.3, t * 1.4, wobble);
  g.strokeStyle = sweep ?? `rgba(${violet},${alpha})`;
  g.lineWidth = 10;
  g.stroke();

  // A fainter echo of the wave, a beat behind.
  wave(g, radius, 2.2, t * 1.1, wobble * 0.6);
  g.strokeStyle = `rgba(${cyan},${0.35 * alpha})`;
  g.lineWidth = 3.5;
  g.stroke();

  const arc = workArc(motion);
  if (arc > 0.01) {
    g.beginPath();
    g.arc(0, 0, 82, t * 3, t * 3 + 1.6);
    g.strokeStyle = `rgba(${magenta},${0.8 * arc})`;
    g.lineWidth = 5;
    g.stroke();
  }
}
