import { request } from "@precursor/host";
import type { Catalogue, Draft, Measure, Preload, Suggestion } from "./preloads";
import type { VoiceOption } from "./settingsChoices";
import type { Opened, Role } from "./transcript";
import type { ListenMode } from "./voiceSession";

export interface JarvisStatus {
  ready: boolean;
  problem: string | null;
  model: string;
  voice: string;
  /** What the assistant is called (a setting; the plugin stays "Jarvis"). */
  assistant_name?: string;
  /** How the microphone listens (absent on an older plugin backend: speakers). */
  listen_mode?: ListenMode;
  /** The wake word's model key ("hey_jarvis"), empty or absent when off. */
  wake_word?: string;
  /** What the user says to wake the assistant ("Hey Jarvis"). */
  wake_phrase?: string;
  /** Whether tones play (absent on an older plugin backend: yes). */
  tones?: boolean;
}

/** A wake word with a pretrained model: it names the assistant. */
export interface WakeWordOption {
  value: string;
  phrase: string;
  name: string;
}

export interface Choice {
  value: string;
  label: string;
}

/** What the settings page offers in its lists. */
export interface JarvisOptions {
  realtime_models: Choice[];
  languages: Choice[];
  voices: VoiceOption[];
  /** The realtime models' own voices, in every language (realtime strategy only). */
  native_voices: string[];
  /** The Speech settings' language, used when Jarvis's own is empty. */
  speech_language: string;
  problem: string | null;
  /** Absent on an older plugin backend. */
  wake_words?: WakeWordOption[];
}

/** A voice session: the chat it is kept in, and when it was used. */
export interface JarvisSession extends Opened {
  created_at: string;
  updated_at: string;
  /** One of Jarvis's own chats; else a topic or chat of the user's where it spoke. */
  owned: boolean;
}

interface SessionOut {
  chat: Opened;
  created_at: string;
  updated_at: string;
  owned?: boolean;
}

const session = (publicId: string) => `/api/jarvis/sessions/${encodeURIComponent(publicId)}`;

export const jarvisApi = {
  status: () => request<JarvisStatus>("/api/jarvis/status"),
  options: () => request<JarvisOptions>("/api/jarvis/options"),
  setListenMode: (listen_mode: ListenMode) =>
    request<void>("/api/jarvis/listen-mode", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listen_mode }),
    }),
  sessions: async (): Promise<JarvisSession[]> =>
    (await request<SessionOut[]>("/api/jarvis/sessions")).map((s) => ({
      ...s.chat,
      created_at: s.created_at,
      updated_at: s.updated_at,
      owned: s.owned ?? true,
    })),
  history: (publicId: string, limit = 60) =>
    request<{ role: Role; content: string }[]>(`${session(publicId)}/history?limit=${limit}`),
  rename: (publicId: string, title: string) =>
    request<void>(session(publicId), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }),
  remove: (publicId: string) => request<void>(session(publicId), { method: "DELETE" }),
  conversation: (publicId: string) =>
    request<Opened>(`/api/jarvis/conversations/${encodeURIComponent(publicId)}`),
};

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** A reply to read aloud: where an <audio> element fetches its MP3. */
export const readingsApi = {
  create: (text: string) => request<{ id: string; url: string }>("/api/jarvis/readings", json({ text })),
};

export const preloadsApi = {
  catalogue: () => request<Catalogue>("/api/jarvis/preloads/catalogue"),
  measure: (preloads: Preload[]) => request<Measure>("/api/jarvis/preloads/measure", json({ preloads })),
  draft: (text: string) => request<Draft>("/api/jarvis/preloads/draft", json({ request: text })),
  suggestions: () => request<Suggestion[]>("/api/jarvis/preloads/suggestions"),
};
