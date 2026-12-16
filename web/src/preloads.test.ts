import { describe, expect, it } from "vitest";
import { DEFAULT_PRELOADS, measureKey, moved, newCustom, statLabel } from "./preloads";

describe("preloads", () => {
  it("moves a read up or down, and not past the ends", () => {
    expect(moved(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moved(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });

  it("measures again only when what is read changes", () => {
    const later = DEFAULT_PRELOADS.map((p) => (p.id === "agenda" ? { ...p, when: "morning" as const } : p));
    expect(measureKey(later)).toBe(measureKey(DEFAULT_PRELOADS));
    const more = DEFAULT_PRELOADS.map((p) => (p.id === "teams" ? { ...p, enabled: true } : p));
    expect(measureKey(more)).not.toBe(measureKey(DEFAULT_PRELOADS));
  });

  it("says how big and how slow a read was", () => {
    expect(statLabel({ words: 120, seconds: 1.25, error: null, cut: false })).toBe("≈ 120 mots · 1,3 s");
    expect(statLabel({ words: 0, seconds: 2, error: "down", cut: false })).toBe("échec");
    expect(statLabel(undefined)).toBe("");
  });

  it("turns a tried draft into a custom read", () => {
    const read = newCustom(
      { label: "PR à relire", server: "github", tool: "search", arguments: { q: "x" }, preview: "", words: 3, seconds: 1, error: null },
      "c-1",
    );
    expect(read).toMatchObject({ id: "c-1", kind: "custom", enabled: true, when: "open", tool: "search" });
  });
});
