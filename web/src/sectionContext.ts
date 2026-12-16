import { createContext } from "react";

/**
 * True inside the Jarvis section's chat view. The voice dock (in the composer's
 * strip) then offers to open the session in Chats; elsewhere, in the Jarvis section.
 */
export const InJarvisSection = createContext(false);
