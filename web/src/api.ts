import { request } from "@precursor/host";
import type { Opened, Role } from "./transcript";

export interface JarvisStatus {
  ready: boolean;
  problem: string | null;
  chat: Opened;
  model: string;
  voice: string;
}

export const jarvisApi = {
  status: () => request<JarvisStatus>("/api/jarvis/status"),
  history: (limit = 30) =>
    request<{ role: Role; content: string }[]>(`/api/jarvis/history?limit=${limit}`),
  conversation: (publicId: string) =>
    request<Opened>(`/api/jarvis/conversations/${encodeURIComponent(publicId)}`),
};
