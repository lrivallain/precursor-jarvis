/**
 * The one Jarvis session of this window, outside React.
 *
 * The voice session, its transcript and its phase live here, in the bundle's
 * module, not in the section's components: leaving the Jarvis view (another
 * section, a topic Jarvis opened) unmounts the view but keeps the
 * conversation going, and any surface (the section, the floating mini orb)
 * reads the same state.
 */

import { apiErrorMessage } from "@precursor/host";
import type { OverlayHost, SectionHost } from "@precursor/host";
import { PLUGIN_ID } from "./ids";
import { jarvisApi, type JarvisSession, type JarvisStatus } from "./api";
import { openConversation } from "./open";
import { EMPTY, historyEntries, reduce, type Entry, type Opened, type TranscriptState } from "./transcript";
import { isTyping, spaceAction } from "./listenKeys";
import { VoiceSession, type ListenMode, type VoiceEvent } from "./voiceSession";
import { takeSession } from "./windowLocks";
import { playEarcon, setTonesEnabled } from "./earcon";

export type Phase = "idle" | "connecting" | "listening" | "hearing" | "thinking" | "speaking" | "paused";

export interface JarvisState {
  status: JarvisStatus | null;
  sessions: JarvisSession[];
  /** The session on screen: the live one, or a past one being read. */
  viewing: string | null;
  /** The session the microphone is in, if any. */
  live: string | null;
  /** The session `transcript` belongs to (the live one, or the one that just ended). */
  transcriptOf: string | null;
  earlier: Entry[];
  phase: Phase;
  error: string | null;
  transcript: TranscriptState;
  /** How the live session's microphone listens. */
  mode: ListenMode;
  /** Push to talk: Space or the orb is held. */
  talking: boolean;
  /** What the live session is in: one of Jarvis's chats, or a topic or chat of the user's. */
  liveKind: "topic" | "chat" | null;
}

/** What the user sees of the phase, from the session's events. */
export function nextPhase(phase: Phase, ev: VoiceEvent): Phase {
  if (ev.type === "jarvis.paused") return ev.paused ? "paused" : "listening";
  if (phase === "paused") return phase;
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

const INITIAL: JarvisState = {
  status: null,
  sessions: [],
  viewing: null,
  live: null,
  transcriptOf: null,
  earlier: [],
  phase: "idle",
  error: null,
  transcript: EMPTY,
  mode: "speakers",
  talking: false,
  liveKind: null,
};

type Listener = () => void;

export class JarvisStore {
  private state: JarvisState = INITIAL;
  private listeners = new Set<Listener>();
  private voice: VoiceSession | null = null;
  private loaded = false;
  /** What the live session held before this connection (when resumed). */
  private liveEarlier: Entry[] = [];

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): JarvisState => this.state;

  private set(patch: Partial<JarvisState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  /** Load status and sessions once per window (cheap to call from every surface). */
  ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    void this.refresh();
  }

  /** Re-read the status alone, e.g. after the settings changed the assistant's name. */
  async refreshStatus(): Promise<void> {
    const status = await jarvisApi.status().catch(() => null);
    if (status) {
      setTonesEnabled(status.tones !== false);
      this.set({ status });
    }
  }

  async refresh(): Promise<void> {
    try {
      const [status, sessions] = await Promise.all([jarvisApi.status(), jarvisApi.sessions()]);
      setTonesEnabled(status.tones !== false);
      this.set({ status, sessions, ...(this.voice ? {} : { mode: status.listen_mode ?? "speakers" }) });
      // The section shows chats; a voice session held in a topic stays in Topics.
      const latest = sessions.find((s) => s.kind !== "topic");
      if (!this.state.viewing && latest) await this.view(latest.public_id);
    } catch (e) {
      this.set({ error: apiErrorMessage(e, "Jarvis is unavailable.") });
    }
  }

  /** Show a session's transcript; the live one also shows what was said since it started. */
  async view(publicId: string): Promise<void> {
    // A session held in a topic can't show in the section's chat view: open the topic.
    const known = this.state.sessions.find((s) => s.public_id === publicId);
    const ref = known ?? (await jarvisApi.conversation(publicId).catch(() => null));
    if (ref?.kind === "topic") {
      this.open(ref);
      return;
    }
    if (publicId === this.state.transcriptOf) {
      this.set({ viewing: publicId, earlier: this.liveEarlier });
      return;
    }
    this.set({ viewing: publicId, earlier: [] });
    try {
      const lines = await jarvisApi.history(publicId, 60);
      if (this.state.viewing === publicId) this.set({ earlier: historyEntries(lines) });
    } catch (e) {
      this.set({ error: apiErrorMessage(e, "Could not load that session.") });
    }
  }

  /** Show no session: the next talk starts a new one. */
  clearView(): void {
    if (!this.state.live) this.set({ viewing: null, earlier: [] });
  }

  /** "Discuter avec Jarvis": a voice session in this topic or chat, with its content. */
  async talkIn(conversation: { kind: "topic" | "chat"; publicId: string }): Promise<void> {
    await this.start(conversation.publicId, conversation.kind);
  }

  /** Talk: resume `publicId` (a topic or chat), or start a new session. */
  async start(publicId?: string | null, kind: "topic" | "chat" = "chat"): Promise<void> {
    const previous = this.voice;
    this.voice = null;
    previous?.stop();
    this.releaseSession?.();
    // One voice session for all the app's windows.
    const release = await takeSession();
    if (!release) {
      this.set({ error: "Une session vocale est déjà ouverte dans une autre fenêtre de Precursor.", phase: "idle" });
      return;
    }
    this.releaseSession = release;
    const resuming = publicId ?? null;
    if (resuming && kind === "chat" && this.state.viewing !== resuming) await this.view(resuming);
    this.liveEarlier = resuming && kind === "chat" ? this.state.earlier : [];
    this.set({
      error: null,
      phase: "connecting",
      transcript: EMPTY,
      live: null,
      transcriptOf: null,
      ...(resuming ? {} : { viewing: null, earlier: [] }),
    });
    // Read now: the listening mode may have changed since the page loaded.
    const status = await jarvisApi.status().catch(() => this.state.status);
    const mode: ListenMode = status?.listen_mode ?? "speakers";
    this.set({ mode, talking: false });
    const voice = new VoiceSession(
      {
        onEvent: (ev) => this.onEvent(voice, ev),
        onSpeaking: (speaking) => {
          if (this.voice !== voice) return;
          const p = this.state.phase;
          this.set({ phase: speaking ? "speaking" : p === "speaking" ? "listening" : p });
        },
        onClosed: () => {
          if (this.voice !== voice) return;
          this.voice = null;
          this.releaseSession?.();
          this.releaseSession = null;
          if (this.state.phase !== "connecting") playEarcon("end");
          this.unbindKeys();
          this.set({
            phase: "idle",
            live: null,
            liveKind: null,
            transcript: reduce(this.state.transcript, { type: "jarvis.closed" }),
          });
          // Give the server a moment to name or drop the session it just closed.
          window.setTimeout(() => void this.reloadSessions(), 2500);
        },
      },
      resuming,
      mode,
    );
    this.voice = voice;
    this.bindKeys();
    try {
      await voice.start();
    } catch (e) {
      this.set({ error: e instanceof Error ? e.message : String(e) });
      voice.stop();
    }
  }

  /** Gives this window's voice session back to the others. */
  private releaseSession: (() => void) | null = null;
  /** Woken by its name: greet as soon as the session listens. */
  private greetWhenListening = false;

  /** The wake word heard: a new session, or the paused one again, greeted either way. */
  wake(): void {
    const { phase } = this.state;
    if (phase !== "idle" && phase !== "paused") return;
    this.greetWhenListening = true;
    if (phase === "idle") void this.start(null);
    else this.setListening(true);
  }

  get isLive(): boolean {
    return this.voice !== null;
  }

  stop(): void {
    this.voice?.stop();
  }

  interrupt(): void {
    this.voice?.interrupt();
  }

  /** The overlay's host (always mounted): opens the Jarvis section from anywhere. */
  private overlayHost: OverlayHost | null = null;

  setOverlayHost(host: OverlayHost | null): void {
    this.overlayHost = host;
  }

  /** Show a session in the Jarvis section, from anywhere (its link, the dock in a chat). */
  openSession(publicId: string): void {
    void this.view(publicId);
    if (this.overlayHost) this.overlayHost.openSection(PLUGIN_ID);
    else window.location.assign(sessionPath(publicId));
  }

  /** The Jarvis section's host, once it is on screen (to open a session as a chat). */
  private host: SectionHost | null = null;

  setHost(host: SectionHost | null): void {
    this.host = host;
  }

  /**
   * Open a conversation in its own section, in this tab: through the section's
   * host, else the overlay's (#663), so a voice session goes on.
   */
  open(ref: Opened): void {
    openConversation(this.host ?? this.overlayHost ?? {}, ref);
  }

  /** Open a session in the Chats section. */
  async openAsChat(publicId: string): Promise<void> {
    this.open(await jarvisApi.conversation(publicId));
  }

  /** The picker next to the orb: applies to the live session at once, and is kept. */
  setMode(mode: ListenMode): void {
    if (mode === this.state.mode) return;
    this.voice?.setMode(mode);
    this.set({ mode, talking: false });
    void jarvisApi.setListenMode(mode).catch(() => undefined);
  }

  /** The dock's answer to what Precursor asked approval for (the voice can answer too). */
  answerApproval(approve: boolean): void {
    this.voice?.send({ type: "jarvis.approval", approve });
    this.dispatch({ type: "jarvis.approvals", items: [] });
  }

    /** Push to talk: hold the microphone open (Space, or the orb held down). */
  talk(on: boolean): void {
    if (!this.voice || this.state.talking === on) return;
    this.voice.setTalking(on);
    this.set({ talking: on });
  }

  private keys: { down: (e: KeyboardEvent) => void; up: (e: KeyboardEvent) => void; blur: () => void } | null = null;

  /** Space, anywhere in the app but a text field, while a session is live. */
  private bindKeys(): void {
    this.unbindKeys();
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.ctrlKey || e.metaKey || e.altKey) return;
      const action = spaceAction(this.state.mode, this.state.phase, isTyping(e.target));
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      if (action === "talk") this.talk(true);
      else if (action === "resume") this.setListening(true);
      else this.interrupt();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !this.state.talking) return;
      e.preventDefault();
      this.talk(false);
    };
    // A key released while the window had no focus never comes back as keyup.
    const blur = () => this.talk(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    this.keys = { down, up, blur };
  }

  private unbindKeys(): void {
    if (!this.keys) return;
    window.removeEventListener("keydown", this.keys.down);
    window.removeEventListener("keyup", this.keys.up);
    window.removeEventListener("blur", this.keys.blur);
    this.keys = null;
  }

  /** Pause or resume listening (the orb while live, or a voice command). */
  setListening(on: boolean): void {
    this.voice?.send({ type: "jarvis.listening", on });
  }

  say(text: string): void {
    const clean = text.trim();
    if (clean && this.voice?.say(clean)) this.dispatch({ type: "jarvis.said", text: clean });
  }

  levels = (): { mic: number; out: number } => this.voice?.levels() ?? { mic: 0, out: 0 };

  async rename(publicId: string, title: string): Promise<void> {
    await jarvisApi.rename(publicId, title);
    await this.reloadSessions();
  }

  async remove(publicId: string): Promise<void> {
    await jarvisApi.remove(publicId);
    if (this.state.viewing === publicId && this.state.live !== publicId) {
      this.set({ viewing: null, earlier: [] });
    }
    await this.reloadSessions();
  }

  private async reloadSessions(): Promise<void> {
    try {
      this.set({ sessions: await jarvisApi.sessions() });
    } catch {
      // the list stays as it was
    }
  }

  private dispatch(ev: VoiceEvent): void {
    this.set({ transcript: reduce(this.state.transcript, ev) });
  }

  private onEvent(voice: VoiceSession, ev: VoiceEvent): void {
    if (this.voice !== voice) return;
    if (ev.type === "error") {
      const err = ev.error as { message?: string } | undefined;
      this.set({ error: err?.message ?? "Voice Live error" });
    }
    if (ev.type === "jarvis.ready") {
      const chat = ev.chat as { public_id: string; kind?: string };
      const topic = chat.kind === "topic";
      this.set({
        live: chat.public_id,
        liveKind: topic ? "topic" : "chat",
        transcriptOf: chat.public_id,
        // A topic stays in the Topics section: the Jarvis section's view is for chats.
        ...(topic ? {} : { viewing: chat.public_id }),
        earlier: this.liveEarlier,
      });
      void this.reloadSessions();
    }
    if (ev.type === "jarvis.echo" && ev.cancelled) voice.hush();
    // The chat engine stopped reading out (the user spoke, or said "stop").
    if (ev.type === "jarvis.hush") voice.hush();
    if (ev.type === "jarvis.paused") {
      if (ev.paused) voice.hush();
      // Paused, the microphone is really off; resuming turns it back on.
      voice.setMuted(Boolean(ev.paused)).catch((e: unknown) => console.warn("Jarvis: microphone", e));
    }
    if (ev.type === "jarvis.command") this.onCommand(voice, String(ev.name));
    // A few turns in, the session got a name from what was said.
    if (ev.type === "jarvis.named") void this.reloadSessions();
    const phase = nextPhase(this.state.phase, ev);
    // Heard, not seen: a tone says it listens now (opened, or out of a pause), or is paused.
    const before = this.state.phase;
    if (phase === "listening" && (before === "connecting" || before === "paused")) {
      voice.chime("ready");
      if (this.greetWhenListening) voice.send({ type: "jarvis.greet" });
      this.greetWhenListening = false;
    }
    else if (phase === "paused" && before !== "paused") voice.chime("pause");
    this.set({ phase });
    this.dispatch(ev);
  }

  private onCommand(voice: VoiceSession, name: string): void {
    if (name === "stop") voice.hush();
    else if (name === "end_session") voice.stop();
    else if (name === "new_session") void this.start(null);
  }
}

export const jarvis = new JarvisStore();

/** A session's own address: the Jarvis section with the session's id. */
export function sessionPath(publicId: string): string {
  return `/${PLUGIN_ID}/${encodeURIComponent(publicId)}`;
}
