import { describe, expect, it } from "vitest";
import { BargeGate, rms } from "./bargeGate";

const tone = (level: number) => Int16Array.from({ length: 480 }, (_, i) => (i % 2 ? 1 : -1) * level * 32767);
const silent = (frames: Int16Array[]) => frames.every((f) => f.every((v) => v === 0));

describe("BargeGate", () => {
  it("passes everything while Jarvis is silent", () => {
    const gate = new BargeGate();
    const frame = tone(0.005);
    expect(gate.push(frame, false, 0)).toEqual([frame]);
  });

  it("silences the echo while Jarvis talks and just after", () => {
    const gate = new BargeGate();
    let t = 0;
    for (let i = 0; i < 50; i++, t += 20) expect(silent(gate.push(tone(0.01), true, t))).toBe(true);
    expect(silent(gate.push(tone(0.01), false, t + 100))).toBe(true);
    expect(gate.push(tone(0.01), false, t + 500)).toHaveLength(1);
    expect(silent(gate.push(tone(0.01), false, t + 520))).toBe(false);
  });

  it("opens for the user talking over Jarvis, with what came just before", () => {
    const gate = new BargeGate();
    let t = 0;
    for (let i = 0; i < 20; i++, t += 20) gate.push(tone(0.01), true, t);
    const sent = [0, 1, 2].map(() => gate.push(tone(0.2), true, (t += 20)));
    expect(sent.slice(0, 2).every(silent)).toBe(true);
    expect(sent[2].length).toBeGreaterThan(3);
    expect(gate.isOpen(t)).toBe(true);
    expect(silent(gate.push(tone(0.01), true, (t += 20)))).toBe(false);
  });

  it("learns a loud echo, so it takes a louder voice to open", () => {
    const gate = new BargeGate();
    let t = 0;
    for (let i = 0; i < 60; i++, t += 20) expect(silent(gate.push(tone(0.03), true, t))).toBe(true);
    for (let i = 0; i < 5; i++, t += 20) expect(silent(gate.push(tone(0.04), true, t))).toBe(true);
    const opened = [0, 1, 2].map(() => gate.push(tone(0.3), true, (t += 20)));
    expect(silent(opened[2])).toBe(false);
  });

  it("measures RMS on a 0 to 1 scale", () => {
    expect(rms(tone(0.5))).toBeCloseTo(0.5, 2);
  });
});
