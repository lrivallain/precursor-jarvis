import { describe, expect, it, vi } from "vitest";

vi.mock("./jarvisStore", () => ({ jarvis: {} }));
vi.mock("./useJarvis", () => ({ useJarvis: () => ({}) }));
vi.mock("./wakeWord", () => ({ WakeDetector: class {} }));
vi.mock("./earcon", () => ({ playEarcon: () => {} }));

const { wakeWanted } = await import("./useWakeWord");

describe("wakeWanted", () => {
  it("listens only with a wake word, in view, and no session using the microphone", () => {
    expect(wakeWanted("hey_jarvis", "idle", true, false)).toBe(true);
    expect(wakeWanted("hey_jarvis", "paused", true, false)).toBe(true);
    expect(wakeWanted("hey_jarvis", "listening", true, false)).toBe(false);
    expect(wakeWanted("hey_jarvis", "connecting", true, false)).toBe(false);
    expect(wakeWanted("hey_jarvis", "idle", false, false)).toBe(false);
    expect(wakeWanted("", "idle", true, false)).toBe(false);
  });

  it("leaves the wake word to the window whose session is open", () => {
    expect(wakeWanted("hey_jarvis", "idle", true, true)).toBe(false);
    // Its own paused session: the open session is this window's.
    expect(wakeWanted("hey_jarvis", "paused", true, true)).toBe(true);
  });

  it("doesn't listen while the user paused it", () => {
    expect(wakeWanted("hey_jarvis", "idle", true, false, true)).toBe(false);
    expect(wakeWanted("hey_jarvis", "paused", true, false, true)).toBe(false);
  });
});
