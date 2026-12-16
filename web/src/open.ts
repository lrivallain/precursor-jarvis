import type { SectionHost } from "@precursor/host";
import { jarvisApi } from "./api";
import { conversationIdIn, type Opened } from "./transcript";

/** What opens a conversation in the app: the section's host, or (#663) the overlay's. */
export type Opener = Partial<Pick<SectionHost, "openTopic" | "openChat" | "openAgent">>;

/** Open a conversation in its own section, in this tab; a new tab only when the host can't. */
export function openConversation(host: Opener, ref: Opened): void {
  const open = ref.kind === "topic" ? host.openTopic : ref.kind === "chat" ? host.openChat : host.openAgent;
  if (open) open(ref.id);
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
