/** The orb's rings: geometry and motion, drawn on a canvas (pure apart from the context). */

import type { Phase } from "./jarvisStore";

export interface Motion {
  /** How far the rings wander from round, in px at the reference size. */
  wobble: number;
  /** Rotation speed, in radians per second. */
  spin: number;
  /** Line opacity. */
  alpha: number;
  /** How much the live sound level adds to the wobble. */
  react: number;
  /** How many rings show (fractional while easing between phases). */
  rings: number;
  /** Glow around the lines and in the centre, 0 to 1. */
  glow: number;
  /** Opacity of the thin arcs drifting outside. */
  arcs: number;
}

/** Idle is one quiet ring; the more Jarvis is engaged, the more rings, motion and light. */
export const MOTION: Record<Phase, Motion> = {
  idle: { wobble: 0.6, spin: 0.05, alpha: 0.5, react: 0, rings: 1, glow: 0.15, arcs: 0 },
  connecting: { wobble: 2, spin: 1.4, alpha: 0.7, react: 0, rings: 2, glow: 0.4, arcs: 0.3 },
  listening: { wobble: 3, spin: 0.2, alpha: 0.8, react: 16, rings: 3, glow: 0.55, arcs: 0.45 },
  hearing: { wobble: 6, spin: 0.4, alpha: 0.95, react: 36, rings: 5, glow: 0.9, arcs: 0.8 },
  thinking: { wobble: 8, spin: 1.7, alpha: 0.9, react: 0, rings: 5, glow: 0.85, arcs: 1 },
  speaking: { wobble: 8, spin: 0.55, alpha: 1, react: 42, rings: 5, glow: 1, arcs: 1 },
  // Live but not listening: still, two dim rings, nothing reacts to the mic.
  paused: { wobble: 0.3, spin: 0.02, alpha: 0.35, react: 0, rings: 2, glow: 0.1, arcs: 0 },
};

/** Blend two motions, so a phase change eases in instead of jumping. */
export function blend(a: Motion, b: Motion, t: number): Motion {
  const out = { ...a };
  for (const key of Object.keys(a) as (keyof Motion)[]) out[key] = a[key] + (b[key] - a[key]) * t;
  return out;
}

interface Ring {
  radius: number;
  width: number;
  color: 0 | 1 | 2;
  speed: number;
  seed: number;
}

const RINGS: Ring[] = [
  { radius: 62, width: 2.2, color: 0, speed: 1, seed: 0.3 },
  { radius: 66, width: 1.4, color: 1, speed: -0.7, seed: 1.7 },
  { radius: 70, width: 1, color: 2, speed: 0.5, seed: 3.1 },
  { radius: 58, width: 0.8, color: 1, speed: -1.3, seed: 4.6 },
  { radius: 74, width: 0.6, color: 0, speed: 0.9, seed: 5.9 },
];

/** Thin partial arcs drifting outside the rings. */
const ARCS = [
  { radius: 82, span: 1.1, speed: 0.4, start: 0.2 },
  { radius: 86, span: 0.6, speed: -0.6, start: 2.4 },
  { radius: 90, span: 1.6, speed: 0.25, start: 4.1 },
  { radius: 79, span: 0.4, speed: -0.9, start: 5.3 },
];

const PALETTE = {
  dark: ["167,139,250", "103,232,249", "232,121,249"],
  light: ["124,58,237", "8,145,178", "192,38,211"],
};

/** A ring's radius at angle `a` and time `t`: a slow, smooth blob. */
export function ringRadius(ring: Ring, a: number, t: number, wobble: number): number {
  const s = ring.seed;
  return (
    ring.radius +
    wobble *
      (0.55 * Math.sin(2 * a + t * 0.9 + s) +
        0.3 * Math.sin(3 * a - t * 1.3 + s * 2) +
        0.15 * Math.sin(5 * a + t * 1.7 + s * 3))
  );
}

const STEPS = 96;

export function drawRings(
  g: CanvasRenderingContext2D,
  size: number,
  t: number,
  motion: Motion,
  level: number,
  dark: boolean,
): void {
  const scale = size / 200;
  const colors = dark ? PALETTE.dark : PALETTE.light;
  g.clearRect(0, 0, size, size);
  g.save();
  g.translate(size / 2, size / 2);
  g.scale(scale, scale);
  // A soft light in the centre, brighter as the voice gets louder.
  const core = motion.glow * (0.12 + 0.35 * level);
  if (core > 0.01) {
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, 70);
    fill.addColorStop(0, `rgba(${colors[2]},${core})`);
    fill.addColorStop(0.6, `rgba(${colors[0]},${core * 0.35})`);
    fill.addColorStop(1, `rgba(${colors[0]},0)`);
    g.fillStyle = fill;
    g.fillRect(-100, -100, 200, 200);
  }
  g.globalCompositeOperation = dark ? "lighter" : "source-over";
  g.lineCap = "round";
  const wobble = motion.wobble + motion.react * level;
  for (const [i, ring] of RINGS.entries()) {
    const shown = Math.min(1, Math.max(0, motion.rings - i));
    if (shown <= 0) continue;
    const rot = t * motion.spin * ring.speed;
    const c = colors[ring.color];
    g.beginPath();
    for (let k = 0; k <= STEPS; k++) {
      const a = (k / STEPS) * Math.PI * 2;
      const r = ringRadius(ring, a, t, wobble) + level * 4;
      const x = r * Math.cos(a + rot);
      const y = r * Math.sin(a + rot);
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = `rgba(${c},${shown * motion.alpha * (0.55 + (0.45 * ring.width) / 2.2)})`;
    g.lineWidth = ring.width * (1 + motion.glow * level * 0.6);
    g.shadowColor = `rgba(${c},${dark ? 0.9 : 0.4})`;
    g.shadowBlur = (dark ? 14 : 5) * motion.glow;
    g.stroke();
  }
  g.shadowBlur = 0;
  if (motion.arcs > 0.01) {
    for (const [i, arc] of ARCS.entries()) {
      const start = arc.start + t * (0.2 + motion.spin) * arc.speed;
      g.beginPath();
      g.arc(0, 0, arc.radius + level * 8, start, start + arc.span * (0.6 + level));
      g.strokeStyle = `rgba(${colors[i % 3]},${motion.arcs * 0.45})`;
      g.lineWidth = 0.7;
      g.stroke();
    }
  }
  g.restore();
}
