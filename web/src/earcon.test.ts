import { describe, expect, it } from "vitest";
import { EARCONS, earconMs, earconSamples, lastToneResult, playEarcon, setTonesEnabled, wavBytes } from "./earcon";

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

  it("makes a WAV file the browser can play: RIFF header, mono 16-bit PCM", () => {
    const wav = wavBytes(earconSamples("wake", 24000, 0.9), 24000);
    const text = (at: number) => String.fromCharCode(...wav.slice(at, at + 4));
    const view = new DataView(wav.buffer);
    expect([text(0), text(8), text(12), text(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(wav.length - 44);
  });

  it("plays nothing when the setting turns tones off", () => {
    setTonesEnabled(false);
    playEarcon("ready");
    expect(lastToneResult()).toBe("sons désactivés dans les réglages");
    setTonesEnabled(true);
  });
});
