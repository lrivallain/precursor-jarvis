import { useEffect, useRef } from "react";
import { BookOpen, Bot, Hand, MessageSquare, Hash, Search, History, Rocket, Send, Sparkles, Wrench } from "lucide-react";
import type { SectionHost } from "@precursor/host";
import { EntryView } from "./Entries";
import { JarvisOrb } from "./JarvisOrb";
import { openConversation } from "./open";
import { useJarvisContext } from "./context";

const TOOL_LABEL: Record<string, { label: string; Icon: typeof Search }> = {
  search_precursor: { label: "Recherche dans Precursor…", Icon: Search },
  recent_conversations: { label: "Coup d'œil aux conversations récentes…", Icon: History },
  read_conversation: { label: "Lecture de la conversation…", Icon: BookOpen },
  open_conversation: { label: "Recherche de la conversation…", Icon: History },
  ask_precursor: { label: "Precursor s'en occupe (outils, Microsoft 365…)", Icon: Wrench },
  start_conversation: { label: "Lancement d'une conversation…", Icon: Rocket },
  continue_conversation: { label: "Envoi à la conversation…", Icon: Send },
};

const KIND_ICON = { topic: Hash, chat: MessageSquare, agent: Bot } as const;

export function JarvisMain({ host }: { host: SectionHost }) {
  const { status, earlier, phase, error, transcript, start, stop, interrupt, say, levels } = useJarvisContext();
  const end = useRef<HTMLDivElement>(null);
  const entries = [...earlier, ...transcript.entries];
  const last = transcript.entries.at(-1);
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [entries.length, last?.kind === "line" ? last.text : last?.kind, transcript.suggestions.length]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative z-10 flex flex-col items-center gap-3 px-6 pt-6 pb-1">
        <JarvisOrb phase={phase} levels={levels} onClick={() => (phase === "idle" ? void start() : stop())} />
        <div className="flex h-8 items-center gap-2 text-xs text-muted">
          {tool ? (
            <span className="flex items-center gap-1.5 text-violet-600 dark:text-violet-300">
              <tool.Icon size={14} /> {tool.label}
            </span>
          ) : phase === "speaking" ? (
            <button
              type="button"
              onClick={interrupt}
              className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 hover:bg-violet-500/10"
            >
              <Hand size={14} /> Interrompre
            </button>
          ) : phase === "idle" ? (
            <span>Cliquez sur l'orbe et parlez. Vous pouvez couper la parole à Jarvis.</span>
          ) : (
            <span>
              {status?.model} · {status?.voice.split(":")[0]}
            </span>
          )}
        </div>
        {status && !status.ready && (
          <div className="max-w-xl rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-text">
            {status.problem} Jarvis utilise la ressource de Réglages → Speech-to-text.
          </div>
        )}
        {error && (
          <div className="max-w-xl rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-text">
            {error}
          </div>
        )}
        {transcript.opened.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            {transcript.opened.map((ref) => {
              const Icon = KIND_ICON[ref.kind];
              return (
                <button
                  key={`${ref.kind}-${ref.id}`}
                  type="button"
                  onClick={() => openConversation(host, ref)}
                  className="flex items-center gap-1.5 rounded-full border border-violet-500/40 bg-violet-500/10 px-3 py-1 text-xs text-text hover:bg-violet-500/20"
                >
                  <Icon size={13} /> {ref.title}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        <div className="jarvis-fade h-full overflow-y-auto px-6 pb-6 pt-20">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          {entries.map((entry) => (
            <EntryView key={entry.id} entry={entry} host={host} onAsk={say} />
          ))}
          {transcript.suggestions.length > 0 && phase !== "idle" && (
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {transcript.suggestions.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => say(text)}
                  className="flex items-center gap-1.5 rounded-full border border-violet-500/40 px-3 py-1 text-xs text-text hover:bg-violet-500/10"
                >
                  <Sparkles size={12} className="text-violet-600 dark:text-violet-300" /> {text}
                </button>
              ))}
            </div>
          )}
          <div ref={end} />
        </div>
        </div>
        {/* Older lines blur and fade out under the orb instead of hitting a hard edge. */}
        <div className="jarvis-blur pointer-events-none absolute inset-x-0 top-0 h-28" />
      </div>
    </div>
  );
}
