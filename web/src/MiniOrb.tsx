import { Pause, Play, VolumeX, type LucideIcon } from "lucide-react";
import type { OverlayHost } from "@precursor/host";
import { useDragPosition } from "./dragPosition";
import { JarvisOrb, PHASE_LABEL } from "./JarvisOrb";
import { jarvis, type Phase } from "./jarvisStore";
import { PLUGIN_ID } from "./ids";
import { TOOL_LABEL } from "./toolLabels";
import { useJarvis } from "./useJarvis";

const SIZE = 60;

interface Action {
  label: string;
  Icon: LucideIcon;
  run: () => void;
}

/** The one thing worth doing right now, shown in the orb's heart on hover. */
export function centerAction(phase: Phase): Action | null {
  switch (phase) {
    case "speaking":
      return { label: "Couper la parole", Icon: VolumeX, run: () => jarvis.interrupt() };
    case "paused":
      return { label: "Reprendre l'écoute", Icon: Play, run: () => jarvis.setListening(true) };
    case "listening":
    case "hearing":
    case "thinking":
      return { label: "Mettre en pause", Icon: Pause, run: () => jarvis.setListening(false) };
    default:
      return null;
  }
}

/**
 * Jarvis while the user is elsewhere in the app: one small living orb,
 * draggable anywhere (it remembers where), starting left of the app's quick
 * actions button. Hovering shows the action that fits the moment in its
 * heart; a click on the rest of it goes back to the Jarvis section.
 */
export function MiniOrb({ host }: { host: OverlayHost }) {
  const { phase, live, transcript } = useJarvis();
  const { pos, moved, handlers } = useDragPosition("precursor.jarvis.miniOrb", SIZE, (vp) => ({
    x: vp.width - SIZE - 96,
    y: vp.height - SIZE - 20,
  }));
  if (!live || host.activeSection === PLUGIN_ID) return null;
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;
  const status = tool ? tool.running : PHASE_LABEL[phase];
  const action = centerAction(phase);
  return (
    <div
      {...handlers}
      data-phase={phase}
      style={{ left: pos.x, top: pos.y, width: SIZE, height: SIZE }}
      className="jarvis-mini group/mini fixed z-40 touch-none select-none rounded-full"
    >
      <JarvisOrb
        phase={phase}
        levels={jarvis.levels}
        size={SIZE}
        label={false}
        hint={`${status} · cliquer pour revenir à Jarvis, glisser pour déplacer`}
        onClick={() => {
          if (!moved()) host.openSection(PLUGIN_ID);
        }}
      />
      {action && (
        <button
          type="button"
          aria-label={action.label}
          data-tooltip={action.label}
          onClick={() => {
            if (!moved()) action.run();
          }}
          className="absolute inset-0 m-auto grid h-8 w-8 scale-75 place-items-center rounded-full bg-violet-600 text-white opacity-0 shadow-md transition duration-150 group-hover/mini:scale-100 group-hover/mini:opacity-100 focus-visible:scale-100 focus-visible:opacity-100 dark:bg-violet-500"
        >
          <action.Icon size={15} />
        </button>
      )}
    </div>
  );
}
