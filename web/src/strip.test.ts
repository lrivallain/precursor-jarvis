import { describe, expect, it } from "vitest";
import { stripEntries } from "./strip";
import type { Entry } from "./transcript";

describe("the composer strip", () => {
  it("keeps only what the chat doesn't hold yet", () => {
    const entries: Entry[] = [
      { kind: "line", id: "1", role: "user", text: "Bonjour" },
      { kind: "line", id: "2", role: "assistant", text: "Je regarde", live: true },
      { kind: "tool", id: "3", name: "ask_precursor", status: "done" },
      { kind: "tool", id: "4", name: "search_precursor", status: "running" },
      { kind: "visual", id: "5", title: "Budget", status: "ready", url: "/raw/x" },
      { kind: "visual", id: "6", title: "Plan", status: "pending" },
      { kind: "visual", id: "7", title: "Raté", status: "failed" },
      { kind: "sources", id: "8", query: "budget", hits: [] },
    ];
    expect(stripEntries(entries).map((e) => e.id)).toEqual(["2", "4", "6", "7"]);
  });

  it("is empty between turns", () => {
    expect(stripEntries([{ kind: "line", id: "1", role: "assistant", text: "Voilà" }])).toEqual([]);
  });
});
