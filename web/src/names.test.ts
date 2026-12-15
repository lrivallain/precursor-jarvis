import { describe, expect, it } from "vitest";
import { assistantName } from "./names";

describe("the assistant's name", () => {
  it("is the setting, else Jarvis", () => {
    expect(assistantName(null)).toBe("Jarvis");
    expect(assistantName({ ready: true, problem: null, model: "m", voice: "v", assistant_name: "  Alfred " })).toBe("Alfred");
    expect(assistantName({ ready: true, problem: null, model: "m", voice: "v", assistant_name: "" })).toBe("Jarvis");
  });
});
