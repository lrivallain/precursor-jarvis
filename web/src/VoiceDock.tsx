import { useContext, type ReactNode } from "react";
import { AudioLines, Bot, Check, Ear, EarOff, Hash, Hand, MessageSquare, MessageSquareShare, Mic, Pause, PhoneOff, Play, Plus, RotateCcw, ShieldQuestion, Sparkles, X, type LucideIcon } from "lucide-react";
import { dockStatus } from "./dock";
import { EntryView } from "./Entries";
import { JarvisOrb } from "./JarvisOrb";
import { jarvis, type Phase } from "./jarvisStore";
import { ModeSwitch } from "./ModeSwitch";
import { InJarvisSection } from "./sectionContext";
import { assistantName } from "./names";
import { stripEntries } from "./strip";
import { TOOL_LABEL } from "./toolLabels";
import type { ApprovalRequest } from "./transcript";
import { useJarvis } from "./useJarvis";
import { setWakePaused, useWakePaused, useWakeState } from "./useWakeWord";

const KIND_ICON = { topic: Hash, chat: MessageSquare, agent: Bot } as const;

type Tone = "primary" | "quiet" | "danger";

const TONES: Record<Tone, string> = {
  primary: "bg-violet-600 text-white shadow-sm hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-400 dark:text-[#14121f]",
  quiet: "text-muted hover:bg-violet-500/10 hover:text-text",
  danger: "text-muted hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400",
};

/** A round icon button, or a pill when it carries a label (the one action that matters now). */
function DockButton({
  icon: Icon,
  label,
  onClick,
  tone = "quiet",
  text,
  kbd,
  onOrb = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  tone?: Tone;
  /** Shown next to the icon (the main action). */
  text?: string;
  /** A keyboard shortcut, shown in the pill. */
  kbd?: string;
  /** Left out on a narrow screen: the orb's heart does the same there. (`!`: the host's
   * unlayered `flex` outranks this bundle's layered utilities.) */
  onOrb?: boolean;
}) {
  const shape = text ? "h-9 gap-2 rounded-full pl-3 pr-3.5 text-sm font-medium" : "h-9 w-9 justify-center rounded-full";
  return (
    <button
      type="button"
      aria-label={label}
      data-tooltip={text ? undefined : label}
      onClick={onClick}
      className={`flex shrink-0 items-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50 ${shape} ${TONES[tone]} ${onOrb ? "max-sm:hidden!" : ""}`}
    >
      <Icon size={17} strokeWidth={2.2} />
      {text && <span>{text}</span>}
      {kbd && <kbd className="rounded-md bg-white/20 px-1.5 py-0.5 font-sans text-[11px] leading-none">{kbd}</kbd>}
    </button>
  );
}

/** The orb starts a new session when idle; while live it pauses or resumes listening. */
function orbClick(phase: Phase, resume: string | null): void {
  if (phase === "idle") void jarvis.start(resume);
  else if (phase === "paused") jarvis.setListening(true);
  else if (phase !== "connecting") jarvis.setListening(false);
}

function orbHint(phase: Phase, holding: boolean, resume: string | null): string {
  if (holding) return "Maintenir pour parler (ou Espace)";
  if (phase === "idle") return resume ? "Reprendre cette session" : "Parler (nouvelle session)";
  if (phase === "paused") return "Reprendre l'écoute";
  return "Mettre l'écoute en pause";
}

/** The buttons that fit the moment: the main one as a pill, the others as icons. */
function Actions({
  phase,
  viewing,
  past,
  orbActs,
}: {
  phase: Phase;
  viewing: string | null;
  past: boolean;
  /** The orb's heart interrupts, pauses and resumes (all but push to talk). */
  orbActs: boolean;
}) {
  // In the Jarvis section, the session opens as a chat; in a chat, in the Jarvis section.
  const inSection = useContext(InJarvisSection);
  const chat = !viewing || phase === "connecting" ? null : inSection ? (
    <DockButton icon={MessageSquareShare} label="Ouvrir dans Chats" onClick={() => void jarvis.openAsChat(viewing)} />
  ) : (
    <DockButton icon={AudioLines} label="Ouvrir la session vocale" onClick={() => jarvis.openSession(viewing)} />
  );
  if (phase === "idle") {
    return past && viewing ? (
      <>
        <DockButton icon={RotateCcw} label="Reprendre cette session" text="Reprendre" tone="primary" onClick={() => void jarvis.start(viewing)} />
        <DockButton icon={Plus} label="Nouvelle session" onClick={() => void jarvis.start(null)} />
        {chat}
      </>
    ) : (
      <DockButton icon={Mic} label="Parler" text="Parler" tone="primary" onClick={() => void jarvis.start(null)} />
    );
  }
  return (
    <>
      {phase === "speaking" && (
        <DockButton icon={Hand} label="Interrompre" text="Interrompre" kbd="Espace" tone="primary" onOrb={orbActs} onClick={() => jarvis.interrupt()} />
      )}
      {phase === "paused" ? (
        <DockButton icon={Play} label="Reprendre l'écoute" text="Reprendre" tone="primary" onOrb onClick={() => jarvis.setListening(true)} />
      ) : (
        phase !== "connecting" && <DockButton icon={Pause} label="Mettre en pause" onOrb={orbActs} onClick={() => jarvis.setListening(false)} />
      )}
      {chat}
      <DockButton icon={PhoneOff} label="Terminer la session" tone="danger" onClick={() => jarvis.stop()} />
    </>
  );
}

/**
 * The voice dock, above the composer of the session on screen: the orb (click,
 * or hold to talk), what is happening in plain words, the actions that fit and
 * the listening mode; below, what is being said and the ways on offered.
 */
export function VoiceDock({ past }: { past: boolean }) {
  const { phase, mode, talking, transcript, status, viewing, liveKind, live: liveId } = useJarvis();
  const name = assistantName(status);
  const tool = transcript.tool ? TOOL_LABEL[transcript.tool] : null;
  const holding = mode === "push_to_talk" && phase !== "idle" && phase !== "connecting" && phase !== "paused";
  const resume = phase === "idle" && past ? viewing : null;
  const wake = useWakeState();
  const wakePaused = useWakePaused();
  const wakePhrase = status?.wake_phrase ?? "";
  const watching = wake.state === "listening";
  const { title, hint } = dockStatus({
    phase,
    mode,
    talking,
    tool: tool?.running ?? null,
    name,
    past,
    wake: { phrase: wakePhrase, state: wakePaused ? "paused" : wake.state },
  });
  const live = phase !== "idle";
  const now = live ? stripEntries(transcript.entries) : [];
  // Not the conversation the session is held in: the user is there already.
  const others = transcript.opened.filter((ref) => ref.public_id !== liveId);

  return (
    <div className="mb-2 flex flex-col gap-2 rounded-2xl border border-border bg-surface/70 p-2 pr-2.5 shadow-sm backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <JarvisOrb
          phase={phase}
          working={tool !== null}
          levels={jarvis.levels}
          size={56}
          label={false}
          hint={orbHint(phase, holding, resume)}
          onClick={() => orbClick(phase, resume)}
          onHold={holding ? (down) => jarvis.talk(down) : undefined}
          pinAction={live}
          watching={watching}
        />
        <div className="min-w-0 flex-1">
          <div className={`flex items-center gap-1.5 text-sm font-medium ${tool ? "text-violet-600 dark:text-violet-300" : "text-text"}`}>
            {tool && <tool.Icon size={14} className="jarvis-icon-live" />}
            <span className="truncate">{title}</span>
          </div>
          {hint && <div className="truncate text-xs text-muted">{hint}</div>}
        </div>
        <div className="flex items-center gap-1">
          <Actions phase={phase} viewing={liveKind === "topic" ? null : viewing} past={past} orbActs={!holding} />
        </div>
        {wakePhrase && (
          <DockButton
            icon={wakePaused ? EarOff : Ear}
            label={wakePaused ? `Écouter « ${wakePhrase} »` : `Mettre en pause l'écoute de « ${wakePhrase} »`}
            tone={wakePaused ? "quiet" : "primary"}
            onClick={() => setWakePaused(!wakePaused)}
          />
        )}
        <div className="hidden h-6 w-px bg-border sm:block" />
        <ModeSwitch mode={mode} onChange={(m) => jarvis.setMode(m)} />
      </div>
      {live && transcript.approvals.length > 0 && <ApprovalCard items={transcript.approvals} />}
      {(now.length > 0 || transcript.suggestions.length > 0 || (live && others.length > 0)) && (
        <div className="flex flex-col gap-2 px-1 pb-1">
          {now.map((entry) => (
            <EntryView key={entry.id} entry={entry} onAsk={(text) => jarvis.say(text)} />
          ))}
          <Chips>
            {live &&
              others.map((ref) => {
                const Icon = KIND_ICON[ref.kind];
                return (
                  <button
                    key={`${ref.kind}-${ref.id}`}
                    type="button"
                    onClick={() => jarvis.open(ref)}
                    className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-text hover:bg-violet-500/10"
                  >
                    <Icon size={13} /> {ref.title}
                  </button>
                );
              })}
            {live &&
              transcript.suggestions.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => jarvis.say(text)}
                  className="flex items-center gap-1.5 rounded-full bg-violet-500/10 px-3 py-1 text-xs text-text hover:bg-violet-500/20"
                >
                  <Sparkles size={12} className="text-violet-600 dark:text-violet-300" /> {text}
                </button>
              ))}
          </Chips>
        </div>
      )}
    </div>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2 empty:hidden">{children}</div>;
}

/** What Precursor waits for the user's approval of: read out too, answered here or by voice. */
function ApprovalCard({ items }: { items: ApprovalRequest[] }) {
  return (
    <div className="mx-1 mb-1 flex flex-col gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
      <div className="flex items-center gap-2 text-sm font-medium text-text">
        <ShieldQuestion size={16} className="text-amber-600 dark:text-amber-400" />
        Precursor demande votre accord
      </div>
      <ul className="flex flex-col gap-1.5">
        {items.map((item, i) => (
          <li key={item.id ?? i} className="flex flex-col gap-0.5">
            <span className="text-sm text-text">
              {item.title}
              {item.risk && (
                <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                  {item.risk}
                </span>
              )}
            </span>
            {item.reason && <span className="text-xs text-muted">{item.reason}</span>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <DockButton icon={Check} label="Approuver" text="Approuver" tone="primary" onClick={() => jarvis.answerApproval(true)} />
        <DockButton icon={X} label="Refuser" text="Refuser" onClick={() => jarvis.answerApproval(false)} />
        <span className="text-xs text-muted">ou répondez à voix haute</span>
      </div>
    </div>
  );
}
