import { useEffect } from "react";
import type { OverlayHost } from "@precursor/host";
import { useDragPosition } from "./dragPosition";
import { JarvisOrb, PHASE_LABEL } from "./JarvisOrb";
import { jarvis } from "./jarvisStore";
import { PLUGIN_ID } from "./ids";
import { TOOL_LABEL } from "./toolLabels";
import { assistantName } from "./names";
import { useJarvis } from "./useJarvis";
import { useWakeState, useWakeWord } from "./useWakeWord";
import { ToneTuner } from "./ToneTuner";

const SIZE = 56;

/**
 * Jarvis while the user is elsewhere in the app: the same orb as in the
 * Jarvis section, small, with no background. Draggable anywhere (it remembers
 * where), starting left of the app's quick actions button. Its heart holds the
 * action on hover; a click elsewhere on it goes back to the Jarvis section.
 */
/** Jarvis's one overlay (a plugin has one): the mini orb, and the tones' tuner when open. */
export function MiniOrb({ host }: { host: OverlayHost }) {
  return (
    <>
      <ToneTuner />
      <FloatingOrb host={host} />
    </>
  );
}

function FloatingOrb({ host }: { host: OverlayHost }) {
  const { phase, live, transcript, status: jarvisStatus } = useJarvis();
  // Mounted app-wide: lets the store open the Jarvis section from anywhere.
  useEffect(() => {
    jarvis.setOverlayHost(host);
    return () => jarvis.setOverlayHost(null);
  }, [host]);
  // Mounted once per window, whatever is on screen: the wake word is heard everywhere.
  useWakeWord();
  const { pos, moved, handlers } = useDragPosition("precursor.jarvis.miniOrb", SIZE, (vp) => ({
    x: vp.width - SIZE - 96,
    y: vp.height - SIZE - 22,
  }));
  const watching = useWakeState().state === "listening";
  if (!live || host.activeSection === PLUGIN_ID) return null;
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;
  const status = tool ? tool.running : PHASE_LABEL[phase];
  return (
    <div
      {...handlers}
      data-phase={phase}
      style={{ left: pos.x, top: pos.y, width: SIZE, height: SIZE }}
      className="jarvis-mini fixed z-40 touch-none select-none"
    >
      <JarvisOrb
        phase={phase}
        working={tool !== null}
        levels={jarvis.levels}
        size={SIZE}
        label={false}
        glass={false}
        hint={`${status}\nCliquer pour revenir à ${assistantName(jarvisStatus)}, glisser pour déplacer`}
        onClick={() => host.openSection(PLUGIN_ID)}
        ignoreClick={moved}
        watching={watching}
      />
    </div>
  );
}
