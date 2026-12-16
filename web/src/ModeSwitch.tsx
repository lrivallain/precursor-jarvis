import { Hand, Headphones, Volume2, type LucideIcon } from "lucide-react";
import { MODE_LABELS } from "./listenKeys";
import type { ListenMode } from "./voiceSession";

const ICONS: Record<ListenMode, LucideIcon> = {
  speakers: Volume2,
  headset: Headphones,
  push_to_talk: Hand,
};

/** How the microphone listens, picked next to the orb (live, and kept for next time). */
export function ModeSwitch({ mode, onChange }: { mode: ListenMode; onChange: (mode: ListenMode) => void }) {
  return (
    <div role="radiogroup" aria-label="Mode d'écoute" className="flex items-center gap-0.5 rounded-full border border-border p-0.5">
      {(Object.keys(MODE_LABELS) as ListenMode[]).map((m) => {
        const Icon = ICONS[m];
        const on = m === mode;
        const tip = `${MODE_LABELS[m].label}\n${MODE_LABELS[m].hint}`;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={MODE_LABELS[m].label}
            data-tooltip={tip}
            onClick={() => onChange(m)}
            className={`grid h-7 w-7 place-items-center rounded-full transition-colors ${
              on ? "bg-violet-500/15 text-violet-600 dark:text-violet-300" : "text-muted hover:text-text"
            }`}
          >
            <Icon size={15} />
          </button>
        );
      })}
    </div>
  );
}
