/** What the assistant is called: a setting; the plugin itself stays "Jarvis". */

import type { JarvisStatus } from "./api";

export const DEFAULT_NAME = "Jarvis";

export function assistantName(status: JarvisStatus | null | undefined): string {
  return status?.assistant_name?.trim() || DEFAULT_NAME;
}

/** The section's labels under the assistant's name: registered once, then updated (#666). */
export function sectionLabels(name: string) {
  return {
    label: name,
    description: `Talk it through out loud; ${name} searches your work and starts topics, chats or agents.`,
    openLabel: `Talk to ${name}`,
    keywords: `${name.toLowerCase()} jarvis voice assistant speech talk vocal`,
  };
}
