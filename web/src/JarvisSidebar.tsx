import { useState } from "react";
import { Archive, Check, Hash, Link2, MessageSquare, Pencil, Plus, Radio, Settings2 } from "lucide-react";
import { useConfirm, type SectionHost } from "@precursor/host";
import type { JarvisSession } from "./api";
import { PHASE_LABEL } from "./JarvisOrb";
import { jarvis, sessionPath } from "./jarvisStore";
import { openConversation } from "./open";
import { useJarvis } from "./useJarvis";
import { PLUGIN_ID } from "./ids";
import { whenLabel } from "./when";

const row =
  "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-text hover:bg-violet-500/10";
const icon = "rounded p-1 text-muted hover:bg-violet-500/15 hover:text-text";

export function JarvisSidebar({ host }: { host: SectionHost }) {
  const { phase, sessions, live, viewing } = useJarvis();
  const current = sessions.filter((s) => s.public_id === live);
  const past = sessions.filter((s) => s.public_id !== live);
  return (
    <div className="flex min-h-0 flex-col gap-1 p-2">
      <div className="px-3 py-2 text-xs uppercase tracking-wide text-muted">{PHASE_LABEL[phase]}</div>
      <button type="button" className={row} onClick={() => void jarvis.start(null)}>
        <Plus size={15} /> Nouvelle session vocale
      </button>
      {current.length > 0 && <Heading>En cours</Heading>}
      {current.map((s) => (
        <SessionRow key={s.public_id} session={s} host={host} live selected={s.public_id === viewing} />
      ))}
      {past.length > 0 && <Heading>Sessions passées</Heading>}
      <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
        {past.map((s) => (
          <SessionRow key={s.public_id} session={s} host={host} selected={s.public_id === viewing} />
        ))}
      </div>
      <button type="button" className={`${row} mt-2`} onClick={() => host.openSettings(PLUGIN_ID)}>
        <Settings2 size={15} /> Voix et modèle
      </button>
    </div>
  );
}

function Heading({ children }: { children: string }) {
  return <div className="px-3 pt-3 pb-1 text-[11px] uppercase tracking-wide text-muted">{children}</div>;
}

function SessionRow({
  session,
  host,
  live = false,
  selected,
}: {
  session: JarvisSession;
  host: SectionHost;
  live?: boolean;
  selected: boolean;
}) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    const path = session.kind === "topic" ? session.url : sessionPath(session.public_id);
    await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  const [title, setTitle] = useState(session.title);

  const save = async () => {
    setEditing(false);
    const next = title.trim();
    if (next && next !== session.title) await jarvis.rename(session.public_id, next);
  };

  const archive = async () => {
    const ok = await confirm({
      title: "Archiver la session",
      message: `« ${session.title} » quitte la liste de Jarvis ; son chat reste dans les archives de Precursor.`,
      confirmLabel: "Archiver",
    });
    if (ok) await jarvis.remove(session.public_id);
  };

  if (editing) {
    return (
      <input
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void save();
          if (e.key === "Escape") setEditing(false);
        }}
        className="mx-1 rounded-md border border-violet-500/40 bg-transparent px-2 py-1.5 text-sm text-text outline-none"
      />
    );
  }

  return (
    <div
      className={`group flex items-center gap-1 rounded-md pr-1 ${selected ? "bg-violet-500/10" : "hover:bg-violet-500/5"}`}
    >
      <button
        type="button"
        // A topic opens in the Topics section; a chat shows here.
        onClick={() => (session.kind === "topic" ? openConversation(host, session) : void jarvis.view(session.public_id))}
        // A double click renames, as in the app's own lists (Jarvis's own sessions only).
        onDoubleClick={
          session.owned
            ? () => {
                setTitle(session.title);
                setEditing(true);
              }
            : undefined
        }
        className="flex min-w-0 flex-1 flex-col px-3 py-1.5 text-left"
      >
        <span className="flex items-center gap-1.5 truncate text-sm text-text">
          {live && <Radio size={13} className="shrink-0 text-violet-600 dark:text-violet-300" />}
          {!live && !session.owned && (
            <Hash size={12} className="shrink-0 text-muted" aria-label={session.kind === "topic" ? "Topic" : "Chat"} />
          )}
          <span className="truncate">{session.title}</span>
        </span>
        <span className="text-[11px] text-muted">{whenLabel(session.updated_at)}</span>
      </button>
      <div className="hidden items-center group-hover:flex">
        <button
          type="button"
          className={icon}
          aria-label={session.kind === "topic" ? "Ouvrir le topic" : "Ouvrir comme chat"}
          data-tooltip={session.kind === "topic" ? "Ouvrir le topic" : "Ouvrir comme chat"}
          onClick={() => openConversation(host, session)}
        >
          <MessageSquare size={13} />
        </button>
        <button
          type="button"
          className={icon}
          aria-label="Copier le lien"
          data-tooltip={copied ? "Lien copié" : "Copier le lien"}
          onClick={() => void copyLink()}
        >
          {copied ? <Check size={13} /> : <Link2 size={13} />}
        </button>
        {session.owned && <button
          type="button"
          className={icon}
          aria-label="Renommer"
          data-tooltip="Renommer"
          onClick={() => {
            setTitle(session.title);
            setEditing(true);
          }}
        >
          <Pencil size={13} />
        </button>}
        {!live && session.owned && (
          <button type="button" className={icon} aria-label="Archiver" data-tooltip="Archiver" onClick={() => void archive()}>
            <Archive size={13} />
          </button>
        )}
      </div>
    </div>
  );
}
