import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { apiErrorMessage } from "@precursor/host";
import { jarvisApi, type JarvisStatus } from "./api";
import { EMPTY, fromHistory, reduce, type Entry } from "./transcript";
import { VoiceSession, type VoiceEvent } from "./voiceSession";

export type Phase = "idle" | "connecting" | "listening" | "hearing" | "thinking" | "speaking";

/** What the user sees of the phase, from the session's events. */
function nextPhase(phase: Phase, ev: VoiceEvent): Phase {
  switch (ev.type) {
    case "session.updated":
      return phase === "connecting" ? "listening" : phase;
    case "input_audio_buffer.speech_started":
      return "hearing";
    case "input_audio_buffer.speech_stopped":
      return "thinking";
    case "response.done":
      return phase === "thinking" ? "listening" : phase;
    default:
      return phase;
  }
}

export function useJarvis() {
  const [status, setStatus] = useState<JarvisStatus | null>(null);
  const [earlier, setEarlier] = useState<Entry[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [transcript, dispatch] = useReducer(reduce, EMPTY);
  const session = useRef<VoiceSession | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, lines] = await Promise.all([jarvisApi.status(), jarvisApi.history(20)]);
      setStatus(s);
      setEarlier(lines.map((l, i) => fromHistory(`h-${i}`, l.role, l.content)));
    } catch (e) {
      setError(apiErrorMessage(e, "Jarvis is unavailable."));
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => session.current?.stop();
  }, [refresh]);

  const onEvent = useCallback((ev: VoiceEvent) => {
    if (ev.type === "error") {
      const err = ev.error as { message?: string } | undefined;
      setError(err?.message ?? "Voice Live error");
    }
    if (ev.type === "jarvis.echo" && ev.cancelled) session.current?.hush();
    setPhase((p) => nextPhase(p, ev));
    dispatch(ev);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setPhase("connecting");
    const s = new VoiceSession({
      onEvent,
      onSpeaking: (speaking) => setPhase((p) => (speaking ? "speaking" : p === "speaking" ? "listening" : p)),
      onClosed: () => {
        session.current = null;
        dispatch({ type: "jarvis.closed" });
        setPhase("idle");
      },
    });
    session.current = s;
    try {
      await s.start();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      s.stop();
    }
  }, [onEvent]);

  const stop = useCallback(() => session.current?.stop(), []);
  const interrupt = useCallback(() => session.current?.interrupt(), []);
  const say = useCallback((text: string) => {
    const clean = text.trim();
    if (clean && session.current?.say(clean)) dispatch({ type: "jarvis.said", text: clean });
  }, []);

  const levels = useCallback(() => session.current?.levels() ?? { mic: 0, out: 0 }, []);

  return { status, earlier, phase, error, transcript, start, stop, interrupt, say, levels, refresh };
}
