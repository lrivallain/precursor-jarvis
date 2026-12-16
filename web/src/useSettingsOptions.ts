import { useEffect, useState } from "react";
import { apiErrorMessage, request } from "@precursor/host";
import { jarvisApi, type JarvisOptions } from "./api";

export interface Provider {
  id: string;
  label: string;
}

export interface Model {
  id: string;
  name: string;
  supported_reasoning_efforts: string[];
}

/** Loads once per mount; `null` while loading. A failure comes back as `error`. */
function useLoaded<T>(load: (() => Promise<T>) | null, key: string): { data: T | null; error: string | null } {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: "", data: null, error: null });
  useEffect(() => {
    if (!load) return;
    let alive = true;
    load().then(
      (data) => alive && setState({ key, data, error: null }),
      (e: unknown) => alive && setState({ key, data: null, error: apiErrorMessage(e) }),
    );
    return () => {
      alive = false;
    };
    // `key` names what `load` reads; a new function each render must not reload.
  }, [key]);
  return state.key === key ? state : { data: null, error: null };
}

export function useJarvisOptions() {
  return useLoaded<JarvisOptions>(jarvisApi.options, "options");
}

export function useProviders() {
  return useLoaded<Provider[]>(() => request<Provider[]>("/api/llm/providers"), "providers");
}

export function useModels(provider: string) {
  const load = provider
    ? () => request<Model[]>(`/api/llm/models?provider=${encodeURIComponent(provider)}`)
    : null;
  return useLoaded<Model[]>(load, `models:${provider}`);
}
