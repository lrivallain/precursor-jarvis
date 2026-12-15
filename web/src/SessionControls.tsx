import { Pause, Play, PhoneOff, RotateCcw } from "lucide-react";
import { jarvis, type Phase } from "./jarvisStore";

const pill =
  "flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-text hover:bg-violet-500/10";

/** Pause, resume and end a live session; resume a past one being read. */
export function SessionControls({
  phase,
  viewing,
  past,
}: {
  phase: Phase;
  viewing: string | null;
  past: boolean;
}) {
  if (phase === "idle") {
    if (!past || !viewing) return null;
    return (
      <button type="button" className={pill} onClick={() => void jarvis.start(viewing)}>
        <RotateCcw size={13} /> Reprendre cette session
      </button>
    );
  }
  if (phase === "connecting") return null;
  return (
    <>
      {phase === "paused" ? (
        <button type="button" className={pill} onClick={() => jarvis.setListening(true)}>
          <Play size={13} /> Reprendre l'écoute
        </button>
      ) : (
        <button type="button" className={pill} onClick={() => jarvis.setListening(false)}>
          <Pause size={13} /> Pause
        </button>
      )}
      <button type="button" className={pill} onClick={() => jarvis.stop()}>
        <PhoneOff size={13} /> Terminer
      </button>
    </>
  );
}
