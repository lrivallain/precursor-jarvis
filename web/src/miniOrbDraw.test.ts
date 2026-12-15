import { describe, expect, it } from "vitest";
import { toneOf } from "./miniOrbDraw";

describe("toneOf", () => {
  it("gives each state one colour family", () => {
    expect(toneOf("listening", false)).toBe("listen");
    expect(toneOf("hearing", false)).toBe("listen");
    expect(toneOf("speaking", false)).toBe("speak");
    expect(toneOf("thinking", false)).toBe("work");
    expect(toneOf("connecting", false)).toBe("work");
    expect(toneOf("paused", true)).toBe("pause");
    expect(toneOf("idle", false)).toBe("idle");
  });

  it("shows work while a tool runs, even if the model is idle", () => {
    expect(toneOf("listening", true)).toBe("work");
  });
});
