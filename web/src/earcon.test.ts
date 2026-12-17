import { describe, expect, it } from "vitest";
import { EARCONS, earconMs, earconSamples } from "./earcon";

describe("earcon", () => {
  it("is short, at the given volume, and starts and ends at silence (no click)", () => {
    for (const { kind } of EARCONS) {
      const s = earconSamples(kind, 16000, 0.5);
      expect(Math.abs(s.length - (earconMs(kind) / 1000) * 16000)).toBeLessThanOrEqual(1);
      expect(earconMs(kind)).toBeLessThan(400);
      const peak = Math.max(...s.map(Math.abs));
      expect(peak).toBeLessThanOrEqual(0.5);
      expect(peak).toBeGreaterThan(0.45);
      expect(s[0]).toBe(0);
      expect(Math.abs(s[s.length - 1])).toBeLessThan(0.01);
    }
  });

  it("is silent at volume 0", () => {
    expect(Math.max(...earconSamples("ready", 16000, 0).map(Math.abs))).toBe(0);
  });
});
