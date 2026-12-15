import { createContext, useContext, type ReactNode } from "react";
import { useJarvis } from "./useJarvis";

type JarvisState = ReturnType<typeof useJarvis>;

const Ctx = createContext<JarvisState | null>(null);

/** One session per mounted section, shared by its sidebar and main pane. */
export function JarvisProvider({ children }: { children: ReactNode }) {
  const state = useJarvis();
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useJarvisContext(): JarvisState {
  const state = useContext(Ctx);
  if (!state) throw new Error("useJarvisContext outside JarvisProvider");
  return state;
}
