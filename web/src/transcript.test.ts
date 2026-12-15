import { describe, expect, it } from "vitest";
import { EMPTY, reduce } from "./transcript";

describe("transcript", () => {
  it("folds deltas into one live line, then settles it", () => {
    let s = reduce(EMPTY, { type: "response.audio_transcript.delta", item_id: "1", delta: "Bon" });
    s = reduce(s, { type: "response.audio_transcript.delta", item_id: "1", delta: "jour" });
    expect(s.lines).toEqual([{ id: "a-1", role: "assistant", text: "Bonjour", live: true }]);
    s = reduce(s, { type: "response.audio_transcript.done", item_id: "1", transcript: "Bonjour." });
    expect(s.lines[0]).toMatchObject({ text: "Bonjour.", live: false });
  });

  it("adds what the user said and skips blanks", () => {
    let s = reduce(EMPTY, { type: "conversation.item.input_audio_transcription.completed", item_id: "u", transcript: " " });
    expect(s.lines).toHaveLength(0);
    s = reduce(s, { type: "conversation.item.input_audio_transcription.completed", item_id: "u", transcript: "Salut" });
    expect(s.lines).toEqual([{ id: "u-u", role: "user", text: "Salut", live: false }]);
  });

  it("tracks the running tool and what it opened", () => {
    let s = reduce(EMPTY, { type: "jarvis.tool", name: "start_conversation", status: "running" });
    expect(s.tool).toBe("start_conversation");
    const opened = { kind: "topic", id: 1, public_id: "p", title: "T", url: "u" };
    s = reduce(s, { type: "jarvis.tool", name: "start_conversation", status: "done", opened });
    expect(s.tool).toBeNull();
    expect(s.opened).toEqual([opened]);
  });

  it("keeps the user's line before the reply when its text comes late", () => {
    let s = reduce(EMPTY, { type: "input_audio_buffer.committed", item_id: "u1" });
    s = reduce(s, { type: "response.audio_transcript.delta", item_id: "a1", delta: "Réponse" });
    s = reduce(s, { type: "conversation.item.input_audio_transcription.completed", item_id: "u1", transcript: "Question" });
    expect(s.lines.map((l) => [l.role, l.text])).toEqual([
      ["user", "Question"],
      ["assistant", "Réponse"],
    ]);
  });

  it("drops the placeholder when nothing was understood", () => {
    let s = reduce(EMPTY, { type: "input_audio_buffer.committed", item_id: "u1" });
    s = reduce(s, { type: "conversation.item.input_audio_transcription.failed", item_id: "u1" });
    expect(s.lines).toEqual([]);
  });
});
