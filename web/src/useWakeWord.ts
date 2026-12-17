import { useEffect, useState, useSyncExternalStore } from "react";
import { playEarcon } from "./earcon";
import { jarvis, type Phase } from "./jarvisStore";
import { useJarvis } from "./useJarvis";
import { WakeDetector, type WakeState } from "./wakeWord";
import { sessionOpen, withEar } from "./windowLocks";

/**
 * Whether this window listens for the wake word: it is set, the window is in
 * view, and either its own session is paused or no window has a session open
 * (the paused one is then the only one listening, to resume it).
 */
export function wakeWanted(
  key: string,
  phase: Phase,
  visible: boolean,
  openElsewhere: boolean,
  paused = false,
): boolean {
  if (!key || !visible || paused) return false;
  return phase === "paused" || (phase === "idle" && !openElsewhere);
}

/** The wake word heard: a tone at once, then a new session, or the paused one listening again. */
export async function onWake(): Promise<void> {
  const { phase } = jarvis.getSnapshot();
  if (phase === "paused" || (phase === "idle" && !(await sessionOpen()))) {
    playEarcon("wake");
    jarvis.wake();
  }
}

/** Whether another window has a voice session open (checked while this one has none). */
function useOpenElsewhere(watch: boolean): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!watch) return setOpen(false);
    let alive = true;
    const check = () => void sessionOpen().then((o) => alive && setOpen(o));
    check();
    const timer = window.setInterval(check, 2000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [watch]);
  return open;
}

// The user's pause of the wake word, kept in this browser (the microphone is this device's).
const PAUSED_KEY = "precursor.jarvis.wakePaused";
const pauseListeners = new Set<() => void>();

export function setWakePaused(paused: boolean): void {
  if (paused) localStorage.setItem(PAUSED_KEY, "1");
  else localStorage.removeItem(PAUSED_KEY);
  pauseListeners.forEach((l) => l());
}

/** Whether the user paused listening for the wake word. */
export function useWakePaused(): boolean {
  return useSyncExternalStore(
    (l) => {
      pauseListeners.add(l);
      return () => pauseListeners.delete(l);
    },
    () => localStorage.getItem(PAUSED_KEY) === "1",
  );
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
 * per window (the overlay); across windows, one listens at a time (the ear)
 * and only one session is open (`windowLocks`).
 */
export function useWakeWord(): void {
  const { status, phase } = useJarvis();
  const key = status?.wake_word ?? "";
  const elsewhere = useOpenElsewhere(Boolean(key) && phase === "idle");
  const want = wakeWanted(key, phase, usePageVisible(), elsewhere, useWakePaused());
  useEffect(() => {
    if (!want) return;
    const giveUp = withEar(() => {
      const detector = new WakeDetector(key, () => void onWake(), setState);
      void detector.start();
      return () => detector.stop();
    });
    return () => {
      giveUp();
      setState("off");
    };
  }, [want, key]);
}
