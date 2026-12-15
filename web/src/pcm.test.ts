import { describe, expect, it } from "vitest";
import { fromBase64, pcm16ToFloat, toBase64 } from "./pcm";

describe("pcm", () => {
  it("round-trips base64", () => {
    const bytes = new Uint8Array([0, 1, 254, 255, 128]);
    expect(new Uint8Array(fromBase64(toBase64(bytes.buffer)))).toEqual(bytes);
  });

  it("scales PCM16 to [-1, 1)", () => {
    const f = pcm16ToFloat(new Int16Array([0, 0x4000, -0x8000]).buffer);
    expect(Array.from(f)).toEqual([0, 0.5, -1]);
  });
});
