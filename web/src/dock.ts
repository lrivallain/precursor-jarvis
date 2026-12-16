/** What the voice dock says about the session, by phase and listening mode (pure, tested). */
import type { Phase } from "./jarvisStore";
import type { ListenMode } from "./voiceSession";

export interface DockStatus {
  /** The state, in a few words. */
  title: string;
  /** What the user can do now. */
  hint: string;
}

export interface DockState {
  phase: Phase;
  mode: ListenMode;
  talking: boolean;
  /** The tool at work, as it reads on screen, if any. */
  tool: string | null;
  name: string;
  /** A past session is on screen, not a live one. */
  past: boolean;
}

export function dockStatus({ phase, mode, talking, tool, name, past }: DockState): DockStatus {
  if (phase === "idle") {
    return past
      ? { title: "Session terminée", hint: "Reprenez-la pour continuer la conversation." }
      : { title: "Prêt", hint: `Touchez l'orbe pour parler à ${name}.` };
  }
  if (phase === "connecting") return { title: "Connexion…", hint: "" };
  if (phase === "paused") return { title: "En pause", hint: "Le micro est coupé. Pour reprendre : l'orbe, Espace ou le bouton." };
  if (phase === "speaking") {
    return {
      title: `${name} parle`,
      hint: mode === "headset" ? "Parlez pour l'interrompre, ou Espace." : "Espace pour l'interrompre.",
    };
  }
  if (tool) return { title: tool, hint: "La réponse arrive à voix haute." };
  if (mode === "push_to_talk") {
    if (talking) return { title: "Je vous écoute…", hint: "Relâchez pour envoyer." };
    if (phase === "thinking") return { title: "Réflexion…", hint: "" };
    return { title: "Maintenez pour parler", hint: "Espace, ou l'orbe. Le texte tapé va aussi à " + name + "." };
  }
  if (phase === "hearing") return { title: "Je vous écoute…", hint: "" };
  if (phase === "thinking") return { title: "Réflexion…", hint: "" };
  return { title: "À l'écoute", hint: `Parlez, ou tapez : le texte va à ${name}.` };
}
