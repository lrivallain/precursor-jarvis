import type { Phase } from "./useJarvis";

const RING: Record<Phase, string> = {
  idle: "from-slate-400/40 to-slate-500/30",
  connecting: "from-violet-400/50 to-indigo-500/40",
  listening: "from-violet-400/70 to-indigo-500/60 jarvis-orb-listening",
  hearing: "from-emerald-400/80 to-teal-500/70 jarvis-orb-listening",
  thinking: "from-amber-300/80 via-violet-400/60 to-indigo-500/70 jarvis-orb-thinking",
  speaking: "from-violet-400 to-fuchsia-500 jarvis-orb-speaking",
};

export const PHASE_LABEL: Record<Phase, string> = {
  idle: "Prêt",
  connecting: "Connexion…",
  listening: "À l'écoute",
  hearing: "Je vous écoute…",
  thinking: "Réflexion…",
  speaking: "Jarvis parle",
};

export function JarvisOrb({ phase, onClick }: { phase: Phase; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={phase === "idle" ? "Start talking to Jarvis" : "Stop"}
      data-tooltip={phase === "idle" ? "Parler à Jarvis" : "Terminer la conversation"}
      className="relative grid h-44 w-44 place-items-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/40"
    >
      <span className={`absolute inset-0 rounded-full bg-gradient-to-br blur-xl ${RING[phase]}`} />
      <span className={`absolute inset-3 rounded-full bg-gradient-to-br ${RING[phase]}`} />
      <span className="absolute inset-8 rounded-full bg-surface/80 shadow-inner" />
      <span className="relative text-sm font-medium text-text">{PHASE_LABEL[phase]}</span>
    </button>
  );
}
