import type { OverlayHost } from "@precursor/host";
import { useDragPosition } from "./dragPosition";
import { JarvisOrb, PHASE_LABEL } from "./JarvisOrb";
import { jarvis } from "./jarvisStore";
import { PLUGIN_ID } from "./ids";
import { TOOL_LABEL } from "./toolLabels";
import { useJarvis } from "./useJarvis";

const SIZE = 56;

/**
 * Jarvis while the user is elsewhere in the app: the same orb as in the
 * Jarvis section, small, on frosted glass. Draggable anywhere (it remembers
 * where), starting left of the app's quick actions button. Its heart holds the
 * action on hover; a click elsewhere on it goes back to the Jarvis section.
 */
export function MiniOrb({ host }: { host: OverlayHost }) {
  const { phase, live, transcript } = useJarvis();
  const { pos, moved, handlers } = useDragPosition("precursor.jarvis.miniOrb", SIZE, (vp) => ({
    x: vp.width - SIZE - 96,
    y: vp.height - SIZE - 22,
  }));
  if (!live || host.activeSection === PLUGIN_ID) return null;
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;
  const status = tool ? tool.running : PHASE_LABEL[phase];
  return (
    <div
      {...handlers}
      data-phase={phase}
      style={{ left: pos.x, top: pos.y, width: SIZE, height: SIZE }}
      className="jarvis-mini fixed z-40 touch-none select-none rounded-full shadow-[0_6px_20px_rgb(0_0_0/0.16)] backdrop-blur-md dark:shadow-[0_6px_20px_rgb(0_0_0/0.45)]"
    >
      <JarvisOrb
        phase={phase}
        working={tool !== null}
        levels={jarvis.levels}
        size={SIZE}
        label={false}
        hint={`${status}\nCliquer pour revenir à Jarvis, glisser pour déplacer`}
        onClick={() => host.openSection(PLUGIN_ID)}
        ignoreClick={moved}
      />
    </div>
  );
}
