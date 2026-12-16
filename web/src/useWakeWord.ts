import { useEffect, useSyncExternalStore } from "react";
import { jarvis, type Phase } from "./jarvisStore";
import { useJarvis } from "./useJarvis";
import { WakeDetector, type WakeState } from "./wakeWord";

/** Whether the wake word is listened for: set, the page in view, and no session using the mic. */
export function wakeWanted(key: string, phase: Phase, visible: boolean): boolean {
  return Boolean(key) && visible && (phase === "idle" || phase === "paused");
}

/** The wake word heard: a new session, or the paused one listening again. */
export function onWake(): void {
  const { phase } = jarvis.getSnapshot();
  if (phase === "idle") void jarvis.start(null);
  else if (phase === "paused") jarvis.setListening(true);
}

// What the listener is doing, for the dock to say (one per window).
let state: { state: WakeState | "off"; detail?: string } = { state: "off" };
const listeners = new Set<() => void>();
function setState(next: WakeState | "off", detail?: string): void {
  state = { state: next, detail };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** What the wake word listener is doing right now. */
export function useWakeState(): { state: WakeState | "off"; detail?: string } {
  return useSyncExternalStore(subscribe, () => state);
}

function usePageVisible(): boolean {
  return useSyncExternalStore(
    (l) => {
      document.addEventListener("visibilitychange", l);
      return () => document.removeEventListener("visibilitychange", l);
    },
    () => document.visibilityState === "visible",
  );
}

/**
 * Listen for the wake word while it may start or resume a session. Mounted once
 * per window (the overlay): a hidden window doesn't listen, so two windows
 * don't both answer.
 */
export function useWakeWord(): void {
  const { status, phase } = useJarvis();
  const key = status?.wake_word ?? "";
  const want = wakeWanted(key, phase, usePageVisible());
  useEffect(() => {
    if (!want) return;
    const detector = new WakeDetector(key, onWake, setState);
    void detector.start();
    return () => {
      detector.stop();
      setState("off");
    };
  }, [want, key]);
}
