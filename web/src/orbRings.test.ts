import { describe, expect, it } from "vitest";
import { MOTION, blend } from "./orbRings";

describe("orb motion", () => {
  it("is one quiet ring when idle and fuller when engaged", () => {
    expect(MOTION.idle.rings).toBe(1);
    expect(MOTION.speaking.rings).toBeGreaterThan(MOTION.listening.rings);
    expect(MOTION.speaking.react).toBeGreaterThan(MOTION.idle.react);
  });

  it("eases between phases", () => {
    const half = blend(MOTION.idle, MOTION.speaking, 0.5);
    expect(half.rings).toBe(3);
    expect(blend(MOTION.idle, MOTION.speaking, 1)).toEqual(MOTION.speaking);
  });
});
