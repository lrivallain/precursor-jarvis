/** What the Space key does in a live session, by listening mode and phase. */
import type { ListenMode } from "./voiceSession";

export type SpaceAction = "talk" | "interrupt" | "resume" | null;

/** Whether a key event lands in something the user types in (Space is theirs then). */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/**
 * Pressing Space: push to talk holds the microphone open; in the other modes
 * it cuts Jarvis off while it speaks (the voice can't, on speakers). Paused,
 * the microphone is off, so Space is how to resume without the mouse.
 */
export function spaceAction(mode: ListenMode, phase: string, typing: boolean): SpaceAction {
  if (typing || phase === "idle" || phase === "connecting") return null;
  if (phase === "paused") return "resume";
  if (mode === "push_to_talk") return "talk";
  return phase === "speaking" ? "interrupt" : null;
}

export const MODE_LABELS: Record<ListenMode, { label: string; hint: string }> = {
  speakers: {
    label: "Haut-parleurs",
    hint: "Le micro se coupe pendant que l'assistant parle. Pour l'interrompre : Espace ou l'orbe.",
  },
  headset: {
    label: "Casque",
    hint: "Le micro reste ouvert : votre voix interrompt l'assistant.",
  },
  push_to_talk: {
    label: "Appuyer pour parler",
    hint: "Maintenez Espace (ou l'orbe) pendant que vous parlez. Idéal dans un bureau partagé.",
  },
};
