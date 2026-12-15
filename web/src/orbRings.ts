/** The orb's rings: geometry and motion, drawn on a canvas (pure apart from the context). */

import type { Phase } from "./useJarvis";

export interface Motion {
  /** How far the rings wander from round, in px at the reference size. */
  wobble: number;
  /** Rotation speed, in radians per second. */
  spin: number;
  /** Line opacity. */
  alpha: number;
  /** How much the live sound level adds to the wobble. */
  react: number;
}

export const MOTION: Record<Phase, Motion> = {
  idle: { wobble: 2, spin: 0.08, alpha: 0.45, react: 0 },
  connecting: { wobble: 3, spin: 0.9, alpha: 0.6, react: 0 },
  listening: { wobble: 4, spin: 0.18, alpha: 0.75, react: 10 },
  hearing: { wobble: 6, spin: 0.25, alpha: 0.9, react: 26 },
  thinking: { wobble: 7, spin: 1.1, alpha: 0.85, react: 0 },
  speaking: { wobble: 7, spin: 0.35, alpha: 1, react: 30 },
};

/** Blend two motions, so a phase change eases in instead of jumping. */
export function blend(a: Motion, b: Motion, t: number): Motion {
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    wobble: mix(a.wobble, b.wobble),
    spin: mix(a.spin, b.spin),
    alpha: mix(a.alpha, b.alpha),
    react: mix(a.react, b.react),
  };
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
  g.globalCompositeOperation = dark ? "lighter" : "source-over";
  g.lineCap = "round";
  const wobble = motion.wobble + motion.react * level;
  for (const ring of RINGS) {
    const rot = t * motion.spin * ring.speed;
    const c = colors[ring.color];
    g.beginPath();
    for (let i = 0; i <= STEPS; i++) {
      const a = (i / STEPS) * Math.PI * 2;
      const r = ringRadius(ring, a, t, wobble);
      const x = r * Math.cos(a + rot);
      const y = r * Math.sin(a + rot);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = `rgba(${c},${motion.alpha * (0.55 + 0.45 * ring.width / 2.2)})`;
    g.lineWidth = ring.width;
    g.shadowColor = `rgba(${c},${dark ? 0.9 : 0.4})`;
    g.shadowBlur = dark ? 10 : 4;
    g.stroke();
  }
  g.shadowBlur = 0;
  for (const [i, arc] of ARCS.entries()) {
    const start = arc.start + t * motion.spin * arc.speed;
    g.beginPath();
    g.arc(0, 0, arc.radius + level * 6, start, start + arc.span);
    g.strokeStyle = `rgba(${colors[i % 3]},${motion.alpha * 0.35})`;
    g.lineWidth = 0.6;
    g.stroke();
  }
  g.restore();
}
