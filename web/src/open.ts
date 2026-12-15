import type { SectionHost } from "@precursor/host";
import { jarvisApi } from "./api";
import { conversationIdIn, type Opened } from "./transcript";

export function openConversation(host: SectionHost, ref: Opened): void {
  if (ref.kind === "topic") host.openTopic(ref.id);
  else if (ref.kind === "chat" && host.openChat) host.openChat(ref.id);
  else if (ref.kind === "agent" && host.openAgent) host.openAgent(ref.id);
  else window.open(ref.url, "_blank", "noopener");
}

/** Open a search hit: in the app when it is a conversation, else its link. */
export async function openLink(host: SectionHost, url: string | null): Promise<void> {
  if (!url) return;
  const publicId = conversationIdIn(url);
  if (publicId) {
    try {
      openConversation(host, await jarvisApi.conversation(publicId));
      return;
    } catch {
      // not a conversation after all: follow the link
    }
  }
  window.open(url, "_blank", "noopener");
}
