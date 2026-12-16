import { describe, expect, it } from "vitest";
import { spaceAction } from "./listenKeys";

describe("spaceAction", () => {
  it("holds the microphone open in push to talk, even over Jarvis", () => {
    expect(spaceAction("push_to_talk", "listening", false)).toBe("talk");
    expect(spaceAction("push_to_talk", "speaking", false)).toBe("talk");
  });

  it("cuts Jarvis off in the other modes, and only while it speaks", () => {
    expect(spaceAction("speakers", "speaking", false)).toBe("interrupt");
    expect(spaceAction("headset", "speaking", false)).toBe("interrupt");
    expect(spaceAction("speakers", "listening", false)).toBeNull();
  });

  it("leaves Space alone while typing or without a session", () => {
    expect(spaceAction("push_to_talk", "listening", true)).toBeNull();
    expect(spaceAction("push_to_talk", "idle", false)).toBeNull();
    expect(spaceAction("speakers", "connecting", false)).toBeNull();
  });

  it("resumes a paused session in every mode, since the microphone is off", () => {
    expect(spaceAction("speakers", "paused", false)).toBe("resume");
    expect(spaceAction("push_to_talk", "paused", false)).toBe("resume");
    expect(spaceAction("headset", "paused", true)).toBeNull();
  });
});
