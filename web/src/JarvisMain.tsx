import { useEffect, useRef } from "react";
import { Bot, Hand, MessageSquare, Hash, Search, History, Rocket } from "lucide-react";
import type { SectionHost } from "@precursor/host";
import { JarvisOrb } from "./JarvisOrb";
import type { Line, Opened } from "./transcript";
import { useJarvisContext } from "./context";

const TOOL_LABEL: Record<string, { label: string; Icon: typeof Search }> = {
  search_precursor: { label: "Recherche dans Precursor…", Icon: Search },
  recent_conversations: { label: "Coup d'œil aux conversations récentes…", Icon: History },
  start_conversation: { label: "Lancement d'une conversation…", Icon: Rocket },
};

const KIND_ICON = { topic: Hash, chat: MessageSquare, agent: Bot } as const;

export function openConversation(host: SectionHost, ref: Opened): void {
  if (ref.kind === "topic") host.openTopic(ref.id);
  else if (ref.kind === "chat" && host.openChat) host.openChat(ref.id);
  else if (ref.kind === "agent" && host.openAgent) host.openAgent(ref.id);
  else window.open(ref.url, "_blank", "noopener");
}

function Bubble({ line }: { line: Line }) {
  const mine = line.role === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm leading-relaxed ${
          mine ? "bg-violet-500/15 text-text" : "border border-border bg-surface text-text"
        } ${line.live ? "opacity-80" : ""}`}
      >
        {line.text}
      </div>
    </div>
  );
}

export function JarvisMain({ host }: { host: SectionHost }) {
  const { status, earlier, phase, error, transcript, start, stop, interrupt } = useJarvisContext();
  const end = useRef<HTMLDivElement>(null);
  const lines = [...earlier, ...transcript.lines];
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines.length, transcript.lines.at(-1)?.text]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col items-center gap-3 border-b border-border px-6 py-8">
        <JarvisOrb phase={phase} onClick={() => (phase === "idle" ? void start() : stop())} />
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
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          {lines.map((line) => (
            <Bubble key={line.id} line={line} />
          ))}
          <div ref={end} />
        </div>
      </div>
    </div>
  );
}
