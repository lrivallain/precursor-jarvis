import { describe, expect, it, vi } from "vitest";

vi.mock("./jarvisStore", () => ({ jarvis: {} }));
vi.mock("./useJarvis", () => ({ useJarvis: () => ({}) }));
vi.mock("./wakeWord", () => ({ WakeDetector: class {} }));

const { wakeWanted } = await import("./useWakeWord");

describe("wakeWanted", () => {
  it("listens only with a wake word, in view, and no session using the microphone", () => {
    expect(wakeWanted("hey_jarvis", "idle", true)).toBe(true);
    expect(wakeWanted("hey_jarvis", "paused", true)).toBe(true);
    expect(wakeWanted("hey_jarvis", "listening", true)).toBe(false);
    expect(wakeWanted("hey_jarvis", "connecting", true)).toBe(false);
    expect(wakeWanted("hey_jarvis", "idle", false)).toBe(false);
    expect(wakeWanted("", "idle", true)).toBe(false);
  });
});
