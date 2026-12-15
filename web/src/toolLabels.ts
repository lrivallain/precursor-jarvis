import { BookOpen, History, Rocket, Search, Send, Wrench, type LucideIcon } from "lucide-react";

/** How each tool reads on screen, while it runs and once done. */
export const TOOL_LABEL: Record<string, { running: string; done: string; Icon: LucideIcon }> = {
  search_precursor: { running: "Recherche dans Precursor…", done: "Recherche dans Precursor", Icon: Search },
  recent_conversations: { running: "Coup d'œil aux conversations récentes…", done: "Conversations récentes", Icon: History },
  read_conversation: { running: "Lecture de la conversation…", done: "Conversation lue", Icon: BookOpen },
  open_conversation: { running: "Recherche de la conversation…", done: "Conversation trouvée", Icon: History },
  ask_precursor: { running: "Precursor s'en occupe (outils, Microsoft 365…)", done: "Demandé à Precursor", Icon: Wrench },
  start_conversation: { running: "Lancement d'une conversation…", done: "Conversation lancée", Icon: Rocket },
  continue_conversation: { running: "Envoi à la conversation…", done: "Message envoyé", Icon: Send },
};
