import { Pause, PhoneOff, Play } from "lucide-react";
import type { OverlayHost } from "@precursor/host";
import { JarvisOrb, PHASE_LABEL } from "./JarvisOrb";
import { jarvis } from "./jarvisStore";
import { PLUGIN_ID } from "./ids";
import { TOOL_LABEL } from "./toolLabels";
import { useJarvis } from "./useJarvis";

const btn = "rounded-full p-1.5 text-muted hover:bg-violet-500/15 hover:text-text";

/**
 * Jarvis while the user is elsewhere in the app: a small orb in the corner
 * that keeps moving with the conversation, with pause and hang up (left of
 * the app's quick actions button). Click it to go back to the Jarvis section.
 */
export function MiniOrb({ host }: { host: OverlayHost }) {
  const { phase, live, transcript } = useJarvis();
  if (!live || host.activeSection === PLUGIN_ID) return null;
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;
  const label = tool ? tool.running : PHASE_LABEL[phase];
  return (
    <div className="fixed right-24 bottom-5 z-40 flex items-center gap-1 rounded-full border border-violet-500/30 bg-surface/90 py-1 pr-2 pl-1 shadow-lg backdrop-blur">
      <JarvisOrb
        phase={phase}
        levels={jarvis.levels}
        size={52}
        label={false}
        hint="Revenir à Jarvis"
        onClick={() => host.openSection(PLUGIN_ID)}
      />
      <span className="max-w-40 truncate px-1 text-xs text-text">{label}</span>
      {phase === "paused" ? (
        <button
          type="button"
          className={btn}
          aria-label="Reprendre l'écoute"
          data-tooltip="Reprendre l'écoute"
          onClick={() => jarvis.setListening(true)}
        >
          <Play size={14} />
        </button>
      ) : (
        <button
          type="button"
          className={btn}
          aria-label="Pause"
          data-tooltip="Mettre l'écoute en pause"
          onClick={() => jarvis.setListening(false)}
        >
          <Pause size={14} />
        </button>
      )}
      <button type="button" className={btn} aria-label="Terminer" data-tooltip="Terminer la session" onClick={() => jarvis.stop()}>
        <PhoneOff size={14} />
      </button>
    </div>
  );
}
