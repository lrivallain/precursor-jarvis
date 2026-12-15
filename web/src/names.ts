/** What the assistant is called: a setting; the plugin itself stays "Jarvis". */

import type { JarvisStatus } from "./api";

export const DEFAULT_NAME = "Jarvis";

export function assistantName(status: JarvisStatus | null | undefined): string {
  return status?.assistant_name?.trim() || DEFAULT_NAME;
}
