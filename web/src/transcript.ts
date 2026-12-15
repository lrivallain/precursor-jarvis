/** The on-screen transcript, folded from Voice Live events (pure, tested). */

export type Role = "user" | "assistant";

export interface Line {
  id: string;
  role: Role;
  text: string;
  /** Still being spoken. */
  live?: boolean;
}

export interface Opened {
  kind: "topic" | "chat" | "agent";
  id: number;
  public_id: string;
  title: string;
  url: string;
}

export interface TranscriptState {
  lines: Line[];
  /** The tool Jarvis is running, if any. */
  tool: string | null;
  opened: Opened[];
}

export const EMPTY: TranscriptState = { lines: [], tool: null, opened: [] };

type Ev = { type: string; [key: string]: unknown };

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function upsert(lines: Line[], id: string, role: Role, update: (text: string) => string, live: boolean): Line[] {
  const at = lines.findIndex((l) => l.id === id);
  if (at === -1) return [...lines, { id, role, text: update(""), live }];
  const next = lines.slice();
  next[at] = { ...next[at], text: update(next[at].text), live };
  return next;
}

export function reduce(state: TranscriptState, ev: Ev): TranscriptState {
  switch (ev.type) {
    // The user's line takes its place when their turn ends, before Jarvis
    // answers; its text arrives later, often after the reply has started.
    case "input_audio_buffer.committed":
      return { ...state, lines: upsert(state.lines, `u-${str(ev.item_id)}`, "user", () => "…", true) };
    case "conversation.item.input_audio_transcription.failed":
      return { ...state, lines: state.lines.filter((l) => l.id !== `u-${str(ev.item_id)}`) };
    case "conversation.item.input_audio_transcription.completed": {
      const text = str(ev.transcript).trim();
      if (!text) return { ...state, lines: state.lines.filter((l) => l.id !== `u-${str(ev.item_id)}`) };
      return { ...state, lines: upsert(state.lines, `u-${str(ev.item_id)}`, "user", () => text, false) };
    }
    case "response.audio_transcript.delta":
      return {
        ...state,
        lines: upsert(state.lines, `a-${str(ev.item_id)}`, "assistant", (t) => t + str(ev.delta), true),
      };
    case "response.audio_transcript.done":
      return {
        ...state,
        lines: upsert(state.lines, `a-${str(ev.item_id)}`, "assistant", (t) => str(ev.transcript) || t, false),
      };
    case "jarvis.tool": {
      if (ev.status === "running") return { ...state, tool: str(ev.name) };
      const opened = ev.opened as Opened | null | undefined;
      return { ...state, tool: null, opened: opened ? [opened, ...state.opened] : state.opened };
    }
    default:
      return state;
  }
}
