import { useEffect, useState, useSyncExternalStore } from "react";
import { Volume2, X } from "lucide-react";
import { EARCONS, playEarcon, setToneVolume, toneContext, toneVolume } from "./earcon";

const OPEN_KEY = "precursor.jarvis.toneTuner";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Show or hide the tones' tuner (kept in this browser). */
export function setToneTunerOpen(open: boolean): void {
  if (open) localStorage.setItem(OPEN_KEY, "1");
  else localStorage.removeItem(OPEN_KEY);
  listeners.forEach((l) => l());
}

/**
 * A small floating panel to set the tones' volume by ear: a slider, each tone
 * to play, and the audio state (a "suspended" context plays nothing).
 */
export function ToneTuner() {
  const open = useSyncExternalStore(subscribe, () => localStorage.getItem(OPEN_KEY) === "1");
  const [volume, setVolume] = useState(toneVolume);
  const [state, setState] = useState("—");
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setState(toneContext()?.state ?? "pas encore créé"), 500);
    return () => window.clearInterval(timer);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed bottom-4 left-4 z-50 w-64 rounded-xl border border-border bg-surface p-3 text-sm text-text shadow-lg">
      <div className="mb-2 flex items-center gap-2 font-medium">
        <Volume2 size={15} className="text-violet-600 dark:text-violet-300" />
        <span className="flex-1">Sons de l'assistant</span>
        <button
          type="button"
          aria-label="Fermer"
          data-tooltip="Fermer"
          onClick={() => setToneTunerOpen(false)}
          className="rounded p-1 text-muted hover:bg-violet-500/10"
        >
          <X size={14} />
        </button>
      </div>
      <label className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          aria-label="Volume des sons"
          onChange={(e) => {
            const v = Number(e.target.value);
            setVolume(v);
            setToneVolume(v);
          }}
          onPointerUp={() => playEarcon("ready", volume)}
          className="flex-1 accent-violet-600"
        />
        <span className="w-10 text-right tabular-nums">{volume.toFixed(2)}</span>
      </label>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {EARCONS.map(({ kind, label }) => (
          <button
            key={kind}
            type="button"
            onClick={() => playEarcon(kind, volume)}
            className="rounded-full border border-border px-2.5 py-1 text-xs hover:bg-violet-500/10"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-2 text-xs text-muted">Audio : {state}</div>
    </div>
  );
}
