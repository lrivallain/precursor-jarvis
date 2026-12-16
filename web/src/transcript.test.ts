import { describe, expect, it } from "vitest";
import { EMPTY, conversationIdIn, fromHistory, historyEntries, reduce } from "./transcript";

describe("transcript", () => {
  it("folds deltas into one live line, then settles it", () => {
    let s = reduce(EMPTY, { type: "response.audio_transcript.delta", item_id: "1", delta: "Bon" });
    s = reduce(s, { type: "response.audio_transcript.delta", item_id: "1", delta: "jour" });
    expect(s.entries).toEqual([{ kind: "line", id: "a-1", role: "assistant", text: "Bonjour", live: true }]);
    s = reduce(s, { type: "response.audio_transcript.done", item_id: "1", transcript: "Bonjour." });
    expect(s.entries[0]).toMatchObject({ text: "Bonjour.", live: false });
  });

  it("adds what the user said and skips blanks", () => {
    let s = reduce(EMPTY, { type: "conversation.item.input_audio_transcription.completed", item_id: "u", transcript: " " });
    expect(s.entries).toHaveLength(0);
    s = reduce(s, { type: "conversation.item.input_audio_transcription.completed", item_id: "u", transcript: "Salut" });
    expect(s.entries).toEqual([{ kind: "line", id: "u-u", role: "user", text: "Salut", live: false }]);
  });

  it("puts a long tool in the timeline, live then done with its output", () => {
    let s = reduce(EMPTY, { type: "jarvis.tool", name: "ask_precursor", call_id: "c1", status: "running" });
    expect(s.entries[0]).toMatchObject({ kind: "tool", id: "t-c1", status: "running" });
    s = reduce(s, { type: "jarvis.tool", name: "ask_precursor", call_id: "c1", status: "done", output: "Deux réunions." });
    expect(s.entries[0]).toMatchObject({ status: "done", output: "Deux réunions." });
    const quick = reduce(EMPTY, { type: "jarvis.tool", name: "suggest_followups", call_id: "c2", status: "running" });
    expect(quick.entries).toEqual([]);
  });

  it("tracks the running tool and what it opened, once each", () => {
    let s = reduce(EMPTY, { type: "jarvis.tool", name: "start_conversation", status: "running" });
    expect(s.tool).toBe("start_conversation");
    const opened = { kind: "topic", id: 1, public_id: "p", title: "T", url: "u" };
    s = reduce(s, { type: "jarvis.tool", name: "start_conversation", status: "done", opened });
    s = reduce(s, { type: "jarvis.tool", name: "continue_conversation", status: "done", opened });
    expect(s.tool).toBeNull();
    expect(s.opened).toEqual([opened]);
  });

  it("keeps the user's line before the reply when its text comes late", () => {
    let s = reduce(EMPTY, { type: "input_audio_buffer.committed", item_id: "u1" });
    s = reduce(s, { type: "response.audio_transcript.delta", item_id: "a1", delta: "Réponse" });
    s = reduce(s, { type: "conversation.item.input_audio_transcription.completed", item_id: "u1", transcript: "Question" });
    expect(s.entries.map((l) => l.kind === "line" && [l.role, l.text])).toEqual([
      ["user", "Question"],
      ["assistant", "Réponse"],
    ]);
  });

  it("drops the placeholder when nothing was understood", () => {
    let s = reduce(EMPTY, { type: "input_audio_buffer.committed", item_id: "u1" });
    s = reduce(s, { type: "conversation.item.input_audio_transcription.failed", item_id: "u1" });
    expect(s.entries).toEqual([]);
  });

  it("shows a visual as pending, then ready in the same place", () => {
    let s = reduce(EMPTY, { type: "jarvis.visual", id: "x", status: "pending", title: "Plan" });
    s = reduce(s, { type: "response.audio_transcript.delta", item_id: "a", delta: "Voilà" });
    s = reduce(s, { type: "jarvis.visual", id: "x", status: "ready", title: "Plan", url: "/raw/canvas/p/plan.canvas.html" });
    expect(s.entries[0]).toEqual({
      kind: "visual",
      id: "v-x",
      title: "Plan",
      status: "ready",
      url: "/raw/canvas/p/plan.canvas.html",
    });
    expect(s.entries).toHaveLength(2);
  });

  it("keeps suggestions until the user speaks or picks one", () => {
    let s = reduce(EMPTY, { type: "jarvis.suggestions", items: ["A", "", "B", "C", "D"] });
    expect(s.suggestions).toEqual(["A", "B", "C"]);
    s = reduce(s, { type: "input_audio_buffer.speech_started" });
    expect(s.suggestions).toEqual([]);
    s = reduce(reduce(s, { type: "jarvis.suggestions", items: ["A"] }), { type: "jarvis.said", text: "A" });
    expect(s.suggestions).toEqual([]);
    expect(s.entries.at(-1)).toMatchObject({ role: "user", text: "A" });
  });

  it("lists search hits, and skips an empty search", () => {
    const hit = { source_kind: "topic", title: "Budget", excerpt: "…", url: "http://x/t/1" };
    let s = reduce(EMPTY, { type: "jarvis.sources", query: "budget", hits: [] });
    expect(s.entries).toEqual([]);
    s = reduce(s, { type: "jarvis.sources", query: "budget", hits: [hit] });
    expect(s.entries[0]).toMatchObject({ kind: "sources", query: "budget", hits: [hit] });
  });
});

describe("echo", () => {
  it("drops the turn Jarvis heard of itself and the reply it got", () => {
    let s = reduce(EMPTY, { type: "response.audio_transcript.done", item_id: "a0", transcript: "Tout s'emboîte." });
    s = reduce(s, { type: "input_audio_buffer.committed", item_id: "u1" });
    s = reduce(s, { type: "response.audio_transcript.delta", item_id: "a1", delta: "Parfait" });
    s = reduce(s, { type: "jarvis.echo", item_id: "u1", cancelled: true, items: ["a1"] });
    expect(s.entries.map((e) => e.id)).toEqual(["a-a0"]);
  });
});

describe("history", () => {
  it("turns a stored canvas fence back into a visual", () => {
    const e = fromHistory("h1", "assistant", "Mon plan\n\n```canvas\nabc/mon plan.canvas.html\n```");
    expect(e).toEqual({
      kind: "visual",
      id: "h1",
      title: "Mon plan",
      status: "ready",
      url: "/raw/canvas/abc/mon%20plan.canvas.html",
    });
    expect(fromHistory("h2", "user", "```canvas\nx\n```")).toMatchObject({ kind: "line" });
  });

  it("folds a request handed to Precursor and its reply into one card", () => {
    const entries = historyEntries([
      { role: "assistant", content: "Je demande à Precursor." },
      { role: "user", content: "Mon agenda ?\n\n(Demande transmise par Jarvis, l'assistant vocal : …)" },
      { role: "assistant", content: "" },
      { role: "assistant", content: "Deux réunions." },
      { role: "assistant", content: "Tu as deux réunions." },
    ]);
    expect(entries.map((e) => e.kind)).toEqual(["line", "tool", "line"]);
    expect(entries[1]).toMatchObject({ name: "ask_precursor", request: "Mon agenda ?", output: "Deux réunions." });
  });

  it("finds a conversation id in a link", () => {
    expect(conversationIdIn("http://h/topics/id/0B7E6A52-3F1C-4D2E-9A8B-1C2D3E4F5A6B#m")).toBe(
      "0b7e6a52-3f1c-4d2e-9a8b-1c2d3e4f5a6b",
    );
    expect(conversationIdIn(null)).toBeNull();
  });
});

describe("a session that ends", () => {
  it("closes the tools still running, which won't report back", () => {
    let state = reduce(EMPTY, { type: "jarvis.tool", name: "ask_precursor", call_id: "c1", status: "running" });
    expect(state.tool).toBe("ask_precursor");
    state = reduce(state, { type: "jarvis.closed" });
    expect(state.tool).toBeNull();
    expect(state.entries.find((e) => e.kind === "tool")).toMatchObject({ status: "done", output: "Interrompu." });
  });
});

describe("approvals", () => {
  it("shows what waits for the user's approval, until answered or the session ends", () => {
    let state = reduce(EMPTY, {
      type: "jarvis.approvals",
      items: [{ id: 7, title: "Ajouter un label", reason: "écrit sur GitHub", risk: "risque faible" }, { id: 8 }],
    });
    expect(state.approvals).toEqual([{ id: 7, title: "Ajouter un label", reason: "écrit sur GitHub", risk: "risque faible" }]);
    expect(reduce(state, { type: "jarvis.approvals", items: [] }).approvals).toEqual([]);
    state = reduce(state, { type: "jarvis.closed" });
    expect(state.approvals).toEqual([]);
  });
});
