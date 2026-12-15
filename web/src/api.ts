import { request } from "@precursor/host";
import type { Opened, Role } from "./transcript";

export interface JarvisStatus {
  ready: boolean;
  problem: string | null;
  model: string;
  voice: string;
  /** What the assistant is called (a setting; the plugin stays "Jarvis"). */
  assistant_name?: string;
}

/** A voice session: the chat it is kept in, and when it was used. */
export interface JarvisSession extends Opened {
  created_at: string;
  updated_at: string;
}

interface SessionOut {
  chat: Opened;
  created_at: string;
  updated_at: string;
}

const session = (publicId: string) => `/api/jarvis/sessions/${encodeURIComponent(publicId)}`;

export const jarvisApi = {
  status: () => request<JarvisStatus>("/api/jarvis/status"),
  sessions: async (): Promise<JarvisSession[]> =>
    (await request<SessionOut[]>("/api/jarvis/sessions")).map((s) => ({
      ...s.chat,
      created_at: s.created_at,
      updated_at: s.updated_at,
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
