import { useEffect, useRef } from "react";
import { Bot, Hand, MessageSquare, Hash, Sparkles } from "lucide-react";
import * as precursor from "@precursor/host";
import type { SectionHost } from "@precursor/host";
import { SessionControls } from "./SessionControls";
import { EntryView } from "./Entries";
import { JarvisOrb } from "./JarvisOrb";
import { ModeSwitch } from "./ModeSwitch";
import { InJarvisSection } from "./sectionContext";
import { openConversation } from "./open";
import { assistantName } from "./names";
import { TOOL_LABEL } from "./toolLabels";
import { jarvis } from "./jarvisStore";
import { useJarvis } from "./useJarvis";

const KIND_ICON = { topic: Hash, chat: MessageSquare, agent: Bot } as const;

/** The host's chat view (#636); an older host has none, and the section keeps its own transcript. */
const ChatView = precursor.ChatView;

export function JarvisMain({ host }: { host: SectionHost }) {
  const { viewing } = useJarvis();
  useEffect(() => {
    jarvis.setHost(host);
    return () => jarvis.setHost(null);
  }, [host]);
  useSessionAddress(host, viewing);

  if (!ChatView) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <LegacyHeader host={host} />
        <LegacyTranscript host={host} current={jarvis.getSnapshot().viewing === jarvis.getSnapshot().transcriptOf} />
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Alerts />
      {viewing ? (
        // The session is an ordinary chat: the host's view shows it all (lines,
        // canvases, tool calls, approvals, links); the voice dock sits above its
        // composer (JarvisStrip).
        <div className="flex min-h-0 flex-1 flex-col">
          <InJarvisSection.Provider value>
            <ChatView key={viewing} publicId={viewing} onArchived={() => jarvis.clearView()} />
          </InJarvisSection.Provider>
        </div>
      ) : (
        <Welcome />
      )}
    </div>
  );
}

/**
 * The session on screen is the section's address (`/jarvis/<id>`): a link opens
 * it, back and forward move between sessions, picking one updates the address.
 */
function useSessionAddress(host: SectionHost, viewing: string | null): void {
  const fromUrl = host.segments[0] ?? null;
  const applied = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (fromUrl !== applied.current) {
      applied.current = fromUrl;
      if (fromUrl && fromUrl !== viewing) {
        void jarvis.view(fromUrl);
        return;
      }
    }
    if (viewing !== fromUrl) {
      applied.current = viewing;
      // From one session to another: a history entry (back returns to it);
      // the section's first address just gets the session shown.
      host.navigate(viewing ? [viewing] : [], undefined, { push: fromUrl !== null });
    }
  }, [fromUrl, viewing, host]);
}

/** No session yet: the orb, and how to start. */
function Welcome() {
  const { phase, status, mode } = useJarvis();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6">
      <JarvisOrb
        phase={phase}
        levels={jarvis.levels}
        size={176}
        hint="Parler (nouvelle session)"
        onClick={() => phase === "idle" && void jarvis.start(null)}
      />
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-base font-medium text-text">Parler à {assistantName(status)}</span>
        <span className="text-sm text-muted">Touchez l'orbe, puis parlez. Dites « pause », « stop » ou « nouvelle discussion ».</span>
      </div>
      <ModeSwitch mode={mode} onChange={(m) => jarvis.setMode(m)} />
    </div>
  );
}

/** What stops Jarvis from working, above everything. */
function Alerts() {
  const { status, error } = useJarvis();
  if ((!status || status.ready) && !error) return null;
  return (
    <div className="flex flex-col items-center gap-2 px-6 pt-3">
      {status && !status.ready && (
        <div className="max-w-xl rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-text">
          {status.problem} Jarvis utilise la ressource de Réglages → Speech-to-text.
        </div>
      )}
      {error && (
        <div className="max-w-xl rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-text">{error}</div>
      )}
    </div>
  );
}

/** The orb above the transcript, for a host without `ChatView` (no composer to dock in). */
function LegacyHeader({ host }: { host: SectionHost }) {
  const { status, phase, error, transcript, viewing, transcriptOf, sessions, mode, talking } = useJarvis();
  const holding = mode === "push_to_talk" && phase !== "idle" && phase !== "connecting" && phase !== "paused";
  const current = viewing !== null && viewing === transcriptOf;
  const past = phase === "idle" && viewing !== null && !current;
  const title = sessions.find((s) => s.public_id === viewing)?.title;
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;
  return (
      <div className="relative z-10 flex flex-col items-center gap-3 px-6 pt-6 pb-1">
        <div className="absolute top-3 right-4">
          <ModeSwitch mode={mode} onChange={(m) => jarvis.setMode(m)} />
        </div>
        <JarvisOrb
          phase={phase}
          working={tool !== null}
          levels={jarvis.levels}
          hint={holding ? "Maintenir pour parler (ou la touche Espace)" : ORB_HINT[orbHint(phase)]}
          onClick={() => orbClick(phase)}
          onHold={holding ? (down) => jarvis.talk(down) : undefined}
          caption={holding && phase === "listening" ? (talking ? "Je vous écoute…" : "Maintenez pour parler") : undefined}
        />
        <div className="flex h-8 items-center gap-2 text-xs text-muted">
          {tool ? (
            <span className="flex items-center gap-1.5 text-violet-600 dark:text-violet-300">
              <tool.Icon size={14} /> {tool.running}
            </span>
          ) : phase === "speaking" ? (
            <button
              type="button"
              onClick={() => jarvis.interrupt()}
              className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 hover:bg-violet-500/10"
            >
              <Hand size={14} /> Interrompre (Espace)
            </button>
          ) : phase === "idle" ? (
            <span>
              {past && title ? `Session « ${title} ». ` : ""}
              Cliquez sur l'orbe et parlez, ou dites « pause », « stop », « nouvelle discussion ».
            </span>
          ) : (
            <span>
              {status?.model} · {status?.voice.split(":")[0]}
            </span>
          )}
          <SessionControls phase={phase} viewing={viewing} past={past} />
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
        {current && transcript.opened.length > 0 && (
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
  );
}

/** The section's own transcript, for a host without `ChatView`. */
function LegacyTranscript({ host, current }: { host: SectionHost; current: boolean }) {
  const { earlier, phase, transcript } = useJarvis();
  const end = useRef<HTMLDivElement>(null);
  const entries = current ? [...earlier, ...transcript.entries] : earlier;
  const last = transcript.entries.at(-1);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [entries.length, last?.kind === "line" ? last.text : last?.kind, transcript.suggestions.length]);

  return (
    <div className="relative min-h-0 flex-1">
      <div className="jarvis-fade h-full overflow-y-auto px-6 pb-6 pt-20">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          {entries.map((entry) => (
            <EntryView key={entry.id} entry={entry} host={host} onAsk={(text) => jarvis.say(text)} />
          ))}
          {current && transcript.suggestions.length > 0 && phase !== "idle" && (
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {transcript.suggestions.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => jarvis.say(text)}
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
  );
}

const ORB_HINT = {
  idle: "Parler (nouvelle session)",
  paused: "Reprendre l'écoute",
  live: "Mettre l'écoute en pause",
} as const;

function orbHint(phase: string): keyof typeof ORB_HINT {
  return phase === "idle" || phase === "paused" ? phase : "live";
}

/** The orb starts a new session when idle; while live it pauses or resumes listening. */
function orbClick(phase: string): void {
  if (phase === "idle") void jarvis.start(null);
  else if (phase === "paused") jarvis.setListening(true);
  else if (phase !== "connecting") jarvis.setListening(false);
}
