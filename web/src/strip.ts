/**
 * What the composer strip shows of a live session: only what the chat itself
 * doesn't hold yet (pure, tested). Finished lines, finished tools and ready
 * visuals are stored in the session's chat and shown there by the chat view.
 */

import type { Entry } from "./transcript";

export function stripEntries(entries: readonly Entry[]): Entry[] {
  return entries.filter((entry) => {
    switch (entry.kind) {
      case "line":
        return entry.live === true;
      case "tool":
        return entry.status === "running";
      case "visual":
        return entry.status !== "ready";
      default:
        // Search results are on screen while Jarvis answers; links it keeps go in the chat.
        return false;
    }
  });
}
