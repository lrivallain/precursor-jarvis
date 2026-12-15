import { Sparkles } from "lucide-react";
import type { ComposerConversation, ComposerStripProps } from "@precursor/host";
import { EntryView } from "./Entries";
import { JarvisMark } from "./JarvisIcon";
import { PHASE_LABEL, orbLabel } from "./JarvisOrb";
import { jarvis } from "./jarvisStore";
import { assistantName } from "./names";
import { stripEntries } from "./strip";
import { useJarvis } from "./useJarvis";

const say = (text: string) => jarvis.say(text);

/**
 * Above the composer of the chat a voice session is in (in the Jarvis
 * section or anywhere else that chat is open): what is being said, the tool
 * at work, a visual on its way, and the ways on Jarvis offered. The rest is
 * in the chat itself.
 */
export function JarvisStrip({ conversation }: ComposerStripProps) {
  const { live, phase, transcript, status: jarvisStatus } = useJarvis();
  const name = assistantName(jarvisStatus);
  if (conversation.kind !== "chat" || conversation.publicId !== live) return null;
  const now = stripEntries(transcript.entries);
  const status = transcript.tool ? orbLabel(phase, true) : PHASE_LABEL[phase];
  return (
    <div className="flex flex-col gap-2 pb-2">
      <div className="flex items-center gap-1.5 text-xs text-muted">
        <JarvisMark size={13} className={transcript.tool ? "jarvis-icon-live" : ""} />
        <span>
          {name} · {status}
        </span>
        <span className="ml-auto">Ce que vous tapez va à {name}.</span>
      </div>
      {now.map((entry) => (
        <EntryView key={entry.id} entry={entry} onAsk={say} />
      ))}
      {transcript.suggestions.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2">
          {transcript.suggestions.map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => say(text)}
              className="flex items-center gap-1.5 rounded-full border border-violet-500/40 px-3 py-1 text-xs text-text hover:bg-violet-500/10"
            >
              <Sparkles size={12} className="text-violet-600 dark:text-violet-300" /> {text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Typed text in the live session's chat goes to Jarvis, who answers aloud. */
export function sendToJarvis(text: string, conversation: ComposerConversation): boolean {
  if (conversation.kind !== "chat" || conversation.publicId !== jarvis.getSnapshot().live) return false;
  jarvis.say(text);
  return true;
}
