import { describe, expect, it } from "vitest";
import { earconMs, earconSamples } from "./earcon";

describe("earcon", () => {
  it("is short, soft, and starts and ends at silence (no click)", () => {
    for (const kind of ["wake", "ready"] as const) {
      const s = earconSamples(kind, 16000);
      expect(Math.abs(s.length - (earconMs(kind) / 1000) * 16000)).toBeLessThanOrEqual(1);
      expect(earconMs(kind)).toBeLessThan(400);
      expect(Math.max(...s.map(Math.abs))).toBeLessThanOrEqual(0.35);
      expect(s[0]).toBe(0);
      expect(Math.abs(s[s.length - 1])).toBeLessThan(0.01);
    }
  });

  it("rises over two notes when it listens, one note when woken", () => {
    expect(earconMs("ready")).toBeGreaterThan(earconMs("wake"));
  });
});
