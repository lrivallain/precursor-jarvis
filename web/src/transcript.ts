/** The on-screen transcript, folded from Voice Live and Jarvis events (pure, tested). */

export type Role = "user" | "assistant";

export interface Line {
  kind: "line";
  id: string;
  role: Role;
  text: string;
  /** Still being spoken. */
  live?: boolean;
}

/** A mini canvas Jarvis drew to go with its answer. */
export interface Visual {
  kind: "visual";
  id: string;
  title: string;
  status: "pending" | "ready" | "failed";
  url?: string;
}

export interface Hit {
  source_kind: string;
  title: string;
  excerpt: string;
  url: string | null;
}

/** What a search found, shown as clickable sources. */
export interface Sources {
  kind: "sources";
  id: string;
  query: string;
  hits: Hit[];
}

/** A tool Jarvis ran: live while it runs, then folded with what it returned. */
export interface ToolRun {
  kind: "tool";
  id: string;
  name: string;
  status: "running" | "done";
  /** When it started and ended, in ms (Date.now()); absent for past runs. */
  startedAt?: number;
  endedAt?: number;
  /** What Jarvis asked, for a request handed to Precursor. */
  request?: string;
  output?: string;
}

export type Entry = Line | Visual | Sources | ToolRun;

export interface Opened {
  kind: "topic" | "chat" | "agent";
  id: number;
  public_id: string;
  title: string;
  url: string;
}

export interface TranscriptState {
  entries: Entry[];
  /** The tool Jarvis is running, if any. */
  tool: string | null;
  opened: Opened[];
  /** Ways to go on Jarvis proposed, until the user speaks or picks one. */
  suggestions: string[];
  /** What Precursor waits for the user's approval of (read out, and in the dock). */
  approvals: ApprovalRequest[];
}

/** A request for the user's approval, as the voice dock shows it. */
export interface ApprovalRequest {
  id: number | null;
  title: string;
  reason: string;
  risk: string;
}

export const EMPTY: TranscriptState = { entries: [], tool: null, opened: [], suggestions: [], approvals: [] };

function approvalsOf(items: unknown): ApprovalRequest[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((i): i is Record<string, unknown> => typeof i === "object" && i !== null)
    .map((i) => ({
      id: typeof i.id === "number" ? i.id : null,
      title: str(i.title),
      reason: str(i.reason),
      risk: str(i.risk),
    }))
    .filter((i) => i.title);
}

type Ev = { type: string; [key: string]: unknown };

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function upsert(
  entries: Entry[],
  id: string,
  role: Role,
  update: (text: string) => string,
  live: boolean,
): Entry[] {
  const at = entries.findIndex((e) => e.id === id);
  if (at === -1) return [...entries, { kind: "line", id, role, text: update(""), live }];
  const current = entries[at];
  if (current.kind !== "line") return entries;
  const next = entries.slice();
  next[at] = { ...current, text: update(current.text), live };
  return next;
}

function drop(state: TranscriptState, id: string): TranscriptState {
  return { ...state, entries: state.entries.filter((e) => e.id !== id) };
}

function visual(state: TranscriptState, ev: Ev): TranscriptState {
  const id = `v-${str(ev.id)}`;
  const status = ev.status === "ready" || ev.status === "failed" ? ev.status : "pending";
  const entry: Visual = { kind: "visual", id, title: str(ev.title), status, url: str(ev.url) || undefined };
  const at = state.entries.findIndex((e) => e.id === id);
  if (at === -1) return { ...state, entries: [...state.entries, entry] };
  const entries = state.entries.slice();
  entries[at] = entry;
  return { ...state, entries };
}

/** Tools whose run is worth a card in the timeline (the others show their result). */
const CARDED = new Set(["ask_precursor", "read_conversation", "continue_conversation", "start_conversation"]);

function toolEvent(state: TranscriptState, ev: Ev): TranscriptState {
  const name = str(ev.name);
  const id = `t-${str(ev.call_id) || name}`;
  if (ev.status === "running") {
    const entries = CARDED.has(name)
      ? [...state.entries, { kind: "tool", id, name, status: "running", startedAt: Date.now() } as ToolRun]
      : state.entries;
    return { ...state, tool: name, entries };
  }
  const opened = ev.opened as Opened | null | undefined;
  const known = opened && state.opened.some((o) => o.public_id === opened.public_id);
  const entries = state.entries.map((e) =>
    e.id === id && e.kind === "tool" ? { ...e, status: "done" as const, endedAt: Date.now(), output: str(ev.output) } : e,
  );
  return {
    ...state,
    tool: null,
    entries,
    opened: opened && !known ? [opened, ...state.opened] : state.opened,
  };
}

let said = 0;

export function reduce(state: TranscriptState, ev: Ev): TranscriptState {
  switch (ev.type) {
    // The user's line takes its place when their turn ends, before Jarvis
    // answers; its text arrives later, often after the reply has started.
    case "input_audio_buffer.committed":
      return { ...state, entries: upsert(state.entries, `u-${str(ev.item_id)}`, "user", () => "…", true) };
    // The session ended: whatever was still running won't report back.
    case "jarvis.approvals":
      return { ...state, approvals: approvalsOf(ev.items) };
    case "jarvis.closed":
      return {
        ...state,
        suggestions: [],
        approvals: [],
        tool: null,
        entries: state.entries.map((e) =>
          e.kind === "tool" && e.status === "running" ? { ...e, status: "done" as const, endedAt: Date.now(), output: "Interrompu." } : e,
        ),
      };
    case "input_audio_buffer.speech_started":
      return state.suggestions.length ? { ...state, suggestions: [] } : state;
    case "conversation.item.input_audio_transcription.failed":
      return drop(state, `u-${str(ev.item_id)}`);
    case "conversation.item.input_audio_transcription.completed": {
      const text = str(ev.transcript).trim();
      if (!text) return drop(state, `u-${str(ev.item_id)}`);
      return { ...state, entries: upsert(state.entries, `u-${str(ev.item_id)}`, "user", () => text, false) };
    }
    // The page's own event: the user picked a suggestion or a canvas asked.
    case "jarvis.said":
      said += 1;
      return {
        ...state,
        suggestions: [],
        entries: [...state.entries, { kind: "line", id: `s-${said}`, role: "user", text: str(ev.text) }],
      };
    case "response.audio_transcript.delta":
      return {
        ...state,
        entries: upsert(state.entries, `a-${str(ev.item_id)}`, "assistant", (t) => t + str(ev.delta), true),
      };
    case "response.audio_transcript.done":
      return {
        ...state,
        entries: upsert(state.entries, `a-${str(ev.item_id)}`, "assistant", (t) => str(ev.transcript) || t, false),
      };
    case "jarvis.tool":
      return toolEvent(state, ev);
    // Jarvis heard itself: its turn and the reply it got are not real.
    case "jarvis.echo": {
      const gone = new Set([`u-${str(ev.item_id)}`]);
      for (const id of Array.isArray(ev.items) ? ev.items : []) gone.add(`a-${str(id)}`);
      return { ...state, entries: state.entries.filter((e) => !gone.has(e.id)) };
    }
    case "jarvis.visual":
      return visual(state, ev);
    case "jarvis.sources": {
      const hits = Array.isArray(ev.hits) ? (ev.hits as Hit[]) : [];
      const entry: Sources = { kind: "sources", id: `q-${state.entries.length}`, query: str(ev.query), hits };
      return hits.length ? { ...state, entries: [...state.entries, entry] } : state;
    }
    case "jarvis.suggestions": {
      const items = Array.isArray(ev.items) ? ev.items.map(str).filter(Boolean) : [];
      return { ...state, suggestions: items.slice(0, 3) };
    }
    default:
      return state;
  }
}

const CANVAS_FENCE = /^([\s\S]*?)\n*```canvas\n([^\n]+)\n```\s*$/;
/** How a request Jarvis handed to Precursor ends (see the plugin's tools.py). */
const DELEGATED = "\n\n(Demande transmise par Jarvis";

/** A stored line, or the visual a stored canvas fence stands for. */
export function fromHistory(id: string, role: Role, content: string): Entry {
  const m = role === "assistant" ? CANVAS_FENCE.exec(content) : null;
  if (!m) return { kind: "line", id, role, text: content };
  const path = m[2].trim().split("/").map(encodeURIComponent).join("/");
  return { kind: "visual", id, title: m[1].trim() || "Visuel", status: "ready", url: `/raw/canvas/${path}` };
}

/** The stored chat as timeline entries: a request to Precursor and its reply fold into one card. */
export function historyEntries(lines: { role: Role; content: string }[]): Entry[] {
  const out: Entry[] = [];
  lines.forEach((line, i) => {
    if (!line.content.trim()) return;
    const at = line.role === "user" ? line.content.indexOf(DELEGATED) : -1;
    if (at !== -1) {
      out.push({ kind: "tool", id: `h-${i}`, name: "ask_precursor", status: "done", request: line.content.slice(0, at) });
      return;
    }
    const last = out.at(-1);
    if (line.role === "assistant" && last?.kind === "tool" && last.output === undefined) {
      last.output = line.content;
      return;
    }
    out.push(fromHistory(`h-${i}`, line.role, line.content));
  });
  return out;
}

/** The public id in a link, when it points at a conversation. */
export function conversationIdIn(url: string | null | undefined): string | null {
  const m = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(url ?? "");
  return m ? m[0].toLowerCase() : null;
}
