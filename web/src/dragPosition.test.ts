import { describe, expect, it } from "vitest";
import { clampPosition, readPosition } from "./dragPosition";

describe("clampPosition", () => {
  const vp = { width: 1000, height: 800 };

  it("keeps a position that fits", () => {
    expect(clampPosition({ x: 300, y: 200 }, 64, vp)).toEqual({ x: 300, y: 200 });
  });

  it("brings it back on screen, with a margin", () => {
    expect(clampPosition({ x: -50, y: 2000 }, 64, vp)).toEqual({ x: 8, y: 728 });
    expect(clampPosition({ x: 990, y: 5 }, 64, vp)).toEqual({ x: 928, y: 8 });
  });
});

describe("readPosition", () => {
  it("reads a stored point and ignores anything else", () => {
    expect(readPosition('{"x":1,"y":2}')).toEqual({ x: 1, y: 2 });
    expect(readPosition('{"x":"1"}')).toBeNull();
    expect(readPosition("nope")).toBeNull();
    expect(readPosition(null)).toBeNull();
  });
});
