import type { ComposerConversation, ComposerStripProps } from "@precursor/host";
import { jarvis } from "./jarvisStore";
import { useJarvis } from "./useJarvis";
import { VoiceDock } from "./VoiceDock";

/**
 * Above the composer of the session on screen: the voice dock (VoiceDock) for
 * the live session wherever its chat is open, and for a past session in the
 * Jarvis section (to resume it). Nothing for any other conversation.
 */
export function JarvisStrip({ conversation }: ComposerStripProps) {
  const { live, viewing } = useJarvis();
  // The live session wherever it is (one of Jarvis's chats, a topic, a chat).
  if (conversation.publicId === live) return <VoiceDock past={false} />;
  if (conversation.kind === "chat" && !live && conversation.publicId === viewing) return <VoiceDock past />;
  return null;
}

/** Typed text in the live session's chat goes to Jarvis, who answers aloud. */
export function sendToJarvis(text: string, conversation: ComposerConversation): boolean {
  if (conversation.publicId !== jarvis.getSnapshot().live) return false;
  jarvis.say(text);
  return true;
}
