import { describe, expect, it } from "vitest";
import { BargeGate, GATE_DEFAULTS, rms } from "./bargeGate";

const tone = (level: number) => Int16Array.from({ length: 480 }, (_, i) => (i % 2 ? 1 : -1) * level * 32767);
const silent = (frames: Int16Array[]) => frames.every((f) => f.every((v) => v === 0));
const headset = () => new BargeGate({ ...GATE_DEFAULTS, bargeIn: true });

describe("BargeGate", () => {
  it("passes everything while Jarvis is silent", () => {
    const gate = new BargeGate();
    const frame = tone(0.005);
    expect(gate.push(frame, false, 0)).toEqual([frame]);
  });

  it("is half-duplex by default: nothing gets through while Jarvis talks, however loud", () => {
    const gate = new BargeGate();
    let t = 0;
    for (let i = 0; i < 50; i++, t += 20) expect(silent(gate.push(tone(0.6), true, t, 0.3))).toBe(true);
  });

  it("guards a tail after Jarvis stops, longer with the output's latency", () => {
    const gate = new BargeGate();
    gate.push(tone(0.1), true, 0, 0.3, 200);
    expect(silent(gate.push(tone(0.1), false, 900, 0, 200))).toBe(true);
    expect(gate.push(tone(0.1), false, 1001, 0, 200)).toHaveLength(1);
    expect(silent(gate.push(tone(0.1), false, 1021, 0, 200))).toBe(false);
  });

  it("with a headset, keeps out an echo that follows what is played, loud syllables included", () => {
    const gate = headset();
    let t = 0;
    // The echo is a third of what is played; the played level swings 5x.
    for (let i = 0; i < 100; i++, t += 20) {
      const played = i % 10 < 5 ? 0.06 : 0.3;
      expect(silent(gate.push(tone(played / 3), true, t, played))).toBe(true);
    }
  });

  it("with a headset, opens for the user talking over Jarvis, with what came just before", () => {
    const gate = headset();
    let t = 0;
    for (let i = 0; i < 20; i++, t += 20) gate.push(tone(0.02), true, t, 0.1);
    const sent = [0, 1, 2, 3].map(() => gate.push(tone(0.3), true, (t += 20), 0.1));
    expect(sent.slice(0, 3).every(silent)).toBe(true);
    expect(sent[3].length).toBeGreaterThan(3);
    expect(gate.isOpen(t)).toBe(true);
    expect(silent(gate.push(tone(0.02), true, (t += 20), 0.1))).toBe(false);
  });

  it("measures RMS on a 0 to 1 scale", () => {
    expect(rms(tone(0.5))).toBeCloseTo(0.5, 2);
    expect(rms(new Int16Array(0))).toBe(0);
  });
});
