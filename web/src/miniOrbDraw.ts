/**
 * The mini orb's drawing: made for 50-odd pixels, so it reads at a glance.
 *
 * One colour per state (green: the microphone is open, violet: Jarvis talks
 * or works, amber: paused) on a ring, and one glyph in the middle: bars that
 * move with the voice being heard, a spinning arc while Jarvis works, three
 * dots while it thinks. Paused and a running tool get an icon from the page
 * instead (crisper than anything drawn here).
 */

import type { Phase } from "./jarvisStore";

export type Tone = "listen" | "speak" | "work" | "pause" | "idle";

export function toneOf(phase: Phase, working: boolean): Tone {
  if (phase === "paused") return "pause";
  if (working || phase === "thinking" || phase === "connecting") return "work";
  if (phase === "speaking") return "speak";
  if (phase === "listening" || phase === "hearing") return "listen";
  return "idle";
}

export const TONE_COLOR: Record<Tone, { light: string; dark: string }> = {
  listen: { light: "#059669", dark: "#34d399" },
  speak: { light: "#7c3aed", dark: "#a78bfa" },
  work: { light: "#7c3aed", dark: "#a78bfa" },
  pause: { light: "#d97706", dark: "#fbbf24" },
  idle: { light: "#64748b", dark: "#94a3b8" },
};

export function toneColor(tone: Tone, dark: boolean): string {
  return dark ? TONE_COLOR[tone].dark : TONE_COLOR[tone].light;
}

/** The icon on a button filled with the tone: the dark theme's tones are light. */
export function onToneColor(dark: boolean): string {
  return dark ? "#0b0d12" : "#ffffff";
}

const BAR_WEIGHTS = [0.55, 0.85, 1, 0.85, 0.55];

export interface MiniFrame {
  /** Seconds, for the motion. */
  t: number;
  tone: Tone;
  /** The voice the bars follow (the user's or Jarvis's), 0 to 1, smoothed. */
  level: number;
  /** The page shows an icon in the middle: draw the ring only. */
  glyph: boolean;
  dark: boolean;
}

/** Draw one frame on a square canvas `px` device pixels wide, for `css` CSS pixels. */
export function drawMini(g: CanvasRenderingContext2D, px: number, css: number, f: MiniFrame): void {
  const s = px / css;
  const c = px / 2;
  const color = toneColor(f.tone, f.dark);
  g.clearRect(0, 0, px, px);
  g.lineCap = "round";

  // The ring: always there, brighter with the voice.
  const r = c - 3 * s;
  const lit = f.tone === "pause" ? 0.85 : f.tone === "idle" ? 0.35 : 0.45 + 0.55 * f.level;
  g.strokeStyle = color;
  g.globalAlpha = f.tone === "work" ? 0.25 : lit;
  g.lineWidth = 2 * s;
  g.beginPath();
  g.arc(c, c, r, 0, Math.PI * 2);
  g.stroke();

  if (f.tone === "work") {
    const start = f.t * 4.2;
    g.globalAlpha = 1;
    g.lineWidth = 2.5 * s;
    g.beginPath();
    g.arc(c, c, r, start, start + Math.PI * 0.7);
    g.stroke();
  }

  g.globalAlpha = 1;
  g.fillStyle = color;
  if (f.glyph) return;
  if (f.tone === "listen" || f.tone === "speak") drawBars(g, c, s, f);
  else if (f.tone === "work") drawDots(g, c, s, f.t);
}

function drawBars(g: CanvasRenderingContext2D, c: number, s: number, f: MiniFrame): void {
  const width = 3 * s;
  const gap = 2.5 * s;
  const min = 3 * s;
  const max = 20 * s;
  const total = BAR_WEIGHTS.length * width + (BAR_WEIGHTS.length - 1) * gap;
  BAR_WEIGHTS.forEach((weight, i) => {
    const wobble = 0.7 + 0.3 * Math.sin(f.t * 9 + i * 1.7);
    // At rest the bars still breathe a little, so the orb never looks dead.
    const idle = (0.35 + 0.15 * Math.sin(f.t * 2.2 + i * 0.9)) * weight;
    const amount = Math.min(1, Math.max(idle, f.level * 1.6 * weight * wobble));
    const h = min + (max - min) * amount;
    const x = c - total / 2 + i * (width + gap);
    roundedBar(g, x, c - h / 2, width, h);
  });
}

function roundedBar(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const r = w / 2;
  g.beginPath();
  g.moveTo(x, y + r);
  g.arc(x + r, y + r, r, Math.PI, 0);
  g.lineTo(x + w, y + h - r);
  g.arc(x + r, y + h - r, r, 0, Math.PI);
  g.closePath();
  g.fill();
}

function drawDots(g: CanvasRenderingContext2D, c: number, s: number, t: number): void {
  for (let i = 0; i < 3; i++) {
    g.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(t * 5 - i * 0.9));
    g.beginPath();
    g.arc(c + (i - 1) * 7 * s, c, 2.2 * s, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}
