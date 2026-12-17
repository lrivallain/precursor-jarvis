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
  /** The wake word, when it is set: what is said, and what its listener is doing. */
  wake?: { phrase: string; state: string };
}

/** What the wake word adds when nothing is live, or the session is paused. */
function wakeHint(wake: DockState["wake"]): string | null {
  if (!wake?.phrase) return null;
  if (wake.state === "listening") return `Dites « ${wake.phrase} »`;
  if (wake.state === "paused") return `« ${wake.phrase} » en pause (bouton oreille)`;
  if (wake.state === "blocked") return `Cliquez dans la page pour que « ${wake.phrase} » soit entendu`;
  if (wake.state === "error") return `« ${wake.phrase} » indisponible (voir la console)`;
  return null;
}

export function dockStatus({ phase, mode, talking, tool, name, past, wake }: DockState): DockStatus {
  const woken = wakeHint(wake);
  if (phase === "idle") {
    if (past) return { title: "Session terminée", hint: "Reprenez-la pour continuer la conversation." };
    return { title: "Prêt", hint: woken ? `${woken}, ou touchez l'orbe.` : `Touchez l'orbe pour parler à ${name}.` };
  }
  if (phase === "connecting") return { title: "Connexion…", hint: "" };
  if (phase === "paused") {
    return woken
      ? { title: "En pause", hint: `${woken} pour reprendre ; seul ce mot est écouté, dans la page.` }
      : { title: "En pause", hint: "Le micro est coupé. Pour reprendre : l'orbe, Espace ou le bouton." };
  }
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
