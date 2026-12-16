import { describe, expect, it } from "vitest";
import { dockStatus, type DockState } from "./dock";

const base: DockState = { phase: "listening", mode: "speakers", talking: false, tool: null, name: "Jarvis", past: false };

describe("dockStatus", () => {
  it("says how to cut the assistant off, by mode", () => {
    expect(dockStatus({ ...base, phase: "speaking" }).hint).toBe("Espace pour l'interrompre.");
    expect(dockStatus({ ...base, phase: "speaking", mode: "headset" }).hint).toContain("Parlez");
  });

  it("tells push to talk when to hold and when to let go", () => {
    expect(dockStatus({ ...base, mode: "push_to_talk" }).title).toBe("Maintenez pour parler");
    expect(dockStatus({ ...base, mode: "push_to_talk", talking: true }).hint).toBe("Relâchez pour envoyer.");
  });

  it("shows the tool at work rather than listening", () => {
    expect(dockStatus({ ...base, tool: "Precursor traite la demande…" }).title).toBe("Precursor traite la demande…");
  });

  it("offers to resume a past session", () => {
    expect(dockStatus({ ...base, phase: "idle", past: true }).title).toBe("Session terminée");
    expect(dockStatus({ ...base, phase: "idle" }).hint).toContain("Jarvis");
  });
});
