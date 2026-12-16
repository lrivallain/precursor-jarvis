import { describe, expect, it } from "vitest";
import { assistantName, sectionLabels } from "./names";

describe("the assistant's name", () => {
  it("is the setting, else Jarvis", () => {
    expect(assistantName(null)).toBe("Jarvis");
    expect(assistantName({ ready: true, problem: null, model: "m", voice: "v", assistant_name: "  Alfred " })).toBe("Alfred");
    expect(assistantName({ ready: true, problem: null, model: "m", voice: "v", assistant_name: "" })).toBe("Jarvis");
  });

  it("names the section, and Jarvis still finds it in the palette", () => {
    const labels = sectionLabels("Alfred");
    expect(labels).toMatchObject({ label: "Alfred", openLabel: "Talk to Alfred" });
    expect(labels.description).toContain("Alfred searches");
    expect(labels.keywords.split(" ")).toEqual(expect.arrayContaining(["alfred", "jarvis", "voice"]));
  });
});
