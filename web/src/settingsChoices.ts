/** The settings page's lists: the chat model's parts, and the voices of a language. */

export interface VoiceOption {
  name: string;
  label: string;
  locale: string;
  gender: string;
  hd: boolean;
}

export interface ChatModel {
  provider: string;
  model: string;
  effort: string;
}

/** `provider/model[/effort]`, as stored; empty parts when unset or malformed. */
export function parseChatModel(spec: string): ChatModel {
  const parts = spec.split("/").map((p) => p.trim());
  if (parts.length < 2 || !parts[0] || !parts[1]) return { provider: "", model: "", effort: "" };
  return { provider: parts[0], model: parts[1], effort: parts[2] ?? "" };
}

/** The stored form; empty (the app's default) until a provider and a model are chosen. */
export function chatModelSpec({ provider, model, effort }: ChatModel): string {
  if (!provider || !model) return "";
  return effort ? `${provider}/${model}/${effort}` : `${provider}/${model}`;
}

/** The voices of `language`, HD ones first, then by name. */
export function voicesFor(voices: readonly VoiceOption[], language: string): VoiceOption[] {
  return voices
    .filter((v) => v.locale.toLowerCase() === language.toLowerCase())
    .sort((a, b) => Number(b.hd) - Number(a.hd) || a.label.localeCompare(b.label));
}

/**
 * The voice to keep after the language or the strategy changed: the current one
 * when it still fits, else the language's first voice.
 */
export function fittingVoice(
  current: string,
  voices: readonly VoiceOption[],
  language: string,
  nativeVoices: readonly string[],
): string {
  if (nativeVoices.includes(current)) return current;
  const offered = voicesFor(voices, language);
  if (offered.length === 0 || offered.some((v) => v.name === current)) return current;
  return offered[0].name;
}

export function voiceLabel(v: VoiceOption): string {
  const gender = v.gender === "Female" ? "femme" : v.gender === "Male" ? "homme" : "";
  return gender ? `${v.label} (${gender})` : v.label;
}
