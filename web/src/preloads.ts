/** The reads made ahead, as the settings page edits them. */

export type PreloadKind = "agenda" | "mails" | "teams" | "tasks" | "files" | "custom";
export type PreloadWhen = "open" | "morning" | "meeting";

export interface Preload {
  id: string;
  kind: PreloadKind;
  enabled: boolean;
  scope: string;
  when: PreloadWhen;
  label: string;
  server: string;
  tool: string;
  arguments: Record<string, unknown>;
}

export interface Catalogue {
  sources: { kind: PreloadKind; label: string; scopes: { value: string; label: string }[] }[];
  max_words: number;
}

export interface ReadStat {
  words: number;
  seconds: number;
  error: string | null;
  cut: boolean;
}

export interface Measure {
  stats: Record<string, ReadStat>;
  words: number;
}

export interface Draft {
  label: string;
  server: string;
  tool: string;
  arguments: Record<string, unknown>;
  preview: string;
  words: number;
  seconds: number;
  error: string | null;
}

export interface Suggestion {
  request: string;
  count: number;
  why: string;
}

export const WHEN_LABELS: Record<PreloadWhen, string> = {
  open: "À chaque session",
  morning: "Le matin",
  meeting: "Avant une réunion",
};

const builtIn = (kind: PreloadKind, scope: string, enabled: boolean): Preload => ({
  id: kind,
  kind,
  enabled,
  scope,
  when: "open",
  label: "",
  server: "",
  tool: "",
  arguments: {},
});

/** The backend's defaults (`config.default_preloads`). */
export const DEFAULT_PRELOADS: Preload[] = [
  builtIn("agenda", "today_tomorrow", true),
  builtIn("mails", "last10", true),
  builtIn("teams", "recent10", false),
  builtIn("tasks", "open", false),
  builtIn("files", "recent10", false),
];

export function newCustom(draft: Draft, id: string): Preload {
  return { ...builtIn("custom", "", true), id, label: draft.label, server: draft.server, tool: draft.tool, arguments: draft.arguments };
}

/** `list` with the item at `index` moved by `step` (order is priority). */
export function moved<T>(list: readonly T[], index: number, step: -1 | 1): T[] {
  const target = index + step;
  if (target < 0 || target >= list.length) return [...list];
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** What a measure depends on: the reads made and their options, not when. */
export function measureKey(preloads: readonly Preload[]): string {
  return JSON.stringify(preloads.filter((p) => p.enabled).map((p) => [p.id, p.scope, p.server, p.tool, p.arguments]));
}

export function statLabel(stat: ReadStat | undefined): string {
  if (!stat) return "";
  if (stat.error) return "échec";
  const time = `${stat.seconds.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`;
  return `≈ ${stat.words} mots · ${time}${stat.cut ? " · coupée" : ""}`;
}
