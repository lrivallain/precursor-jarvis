import { useEffect, useSyncExternalStore } from "react";
import { jarvis, type JarvisState } from "./jarvisStore";

export type { Phase } from "./jarvisStore";

/** The window's Jarvis state, kept current; the actions are on `jarvis`. */
export function useJarvis(): JarvisState {
  useEffect(() => jarvis.ensureLoaded(), []);
  return useSyncExternalStore(jarvis.subscribe, jarvis.getSnapshot);
}
