import { describe, expect, it } from "vitest";
import { MOTION, WATCHING, blend, fade, motionFor, workArc } from "./orbRings";

describe("orb motion", () => {
  it("is calm when idle and reacts to the voice when engaged", () => {
    expect(MOTION.idle.react).toBe(0);
    expect(MOTION.speaking.react).toBeGreaterThan(MOTION.listening.react);
    expect(MOTION.speaking.wobble).toBeGreaterThan(MOTION.idle.wobble);
  });

  it("eases between phases", () => {
    const half = blend(MOTION.idle, MOTION.speaking, 0.5);
    expect(half.alpha).toBeCloseTo(0.8);
    expect(blend(MOTION.idle, MOTION.speaking, 1)).toEqual(MOTION.speaking);
  });

  it("fades to grey while paused, keeps its colours while engaged", () => {
    expect(fade(MOTION.paused)).toBeCloseTo(1);
    expect(fade(MOTION.listening)).toBe(0);
    expect(fade(MOTION.speaking)).toBe(0);
  });

  it("shows the work arc while a tool runs, and keeps reacting to the voice", () => {
    const working = motionFor("listening", true);
    expect(workArc(working)).toBe(1);
    expect(working.react).toBe(MOTION.listening.react);
    expect(workArc(motionFor("speaking", true))).toBe(1);
    expect(motionFor("listening", false)).toEqual(MOTION.listening);
    expect(motionFor("paused", true)).toEqual(MOTION.paused);
  });

  it("shows the work arc while Jarvis thinks or connects, not while it talks or listens", () => {
    expect(workArc(MOTION.thinking)).toBe(1);
    expect(workArc(MOTION.connecting)).toBeGreaterThan(0.5);
    expect(workArc(MOTION.speaking)).toBe(0);
    expect(workArc(MOTION.listening)).toBe(0);
    const half = workArc(blend(MOTION.listening, MOTION.thinking, 0.5));
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(1);
  });

  it("keeps a calm, coloured wave while the wake word is listened for", () => {
    expect(motionFor("idle", false, true)).toBe(WATCHING);
    expect(motionFor("paused", false, true)).toBe(WATCHING);
    expect(motionFor("listening", false, true)).toBe(MOTION.listening);
    expect(WATCHING.wobble).toBeGreaterThan(MOTION.idle.wobble);
    expect(WATCHING.alpha).toBeGreaterThan(MOTION.idle.alpha);
    expect(WATCHING.spin).toBeGreaterThan(MOTION.idle.spin);
    expect(fade(WATCHING)).toBe(0); // in colour, even out of a pause
  });
});
