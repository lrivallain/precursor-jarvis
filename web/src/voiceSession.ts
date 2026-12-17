/**
 * One live conversation with Jarvis: microphone in, Voice Live out.
 *
 * The microphone goes to the plugin's WebSocket as PCM16 frames; audio deltas
 * are scheduled back to back the moment they arrive (the service's echo
 * cancellation assumes immediate playback), and cut at once when the user
 * starts talking (barge-in; the service truncates its own side).
 */

import { BargeGate, GATE_DEFAULTS } from "./bargeGate";
import { echoCancelledOutput, type Output } from "./loopback";
import { earconMs, playEarcon, type Earcon } from "./earcon";
import { CAPTURE_WORKLET, SAMPLE_RATE, fromBase64, pcm16ToFloat, toBase64 } from "./pcm";

export type VoiceEvent = { type: string; [key: string]: unknown };

/**
 * How the microphone listens: always, the voice cutting Jarvis off (a headset);
 * shut while Jarvis is heard (speakers); only while Space or the orb is held.
 */
export type ListenMode = "headset" | "speakers" | "push_to_talk";

export interface VoiceSessionHandlers {
  onEvent: (event: VoiceEvent) => void;
  /** Whether Jarvis's audio is playing, as it starts and drains. */
  onSpeaking: (speaking: boolean) => void;
  onClosed: () => void;
}

function analyser(ctx: AudioContext): AnalyserNode {
  const node = ctx.createAnalyser();
  node.fftSize = 512;
  node.smoothingTimeConstant = 0.6;
  return node;
}

function liveUrl(resuming: string | null): string {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  const query = resuming ? `?session=${encodeURIComponent(resuming)}` : "";
  return `${scheme}://${location.host}/api/jarvis/live${query}`;
}

export class VoiceSession {
  private ws: WebSocket | null = null;
  private ctx: AudioContext | null = null;
  private mic: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  /** Paused: the microphone is released (the browser shows it off), nothing is sent. */
  private muted = false;
  /** While a tone plays, the microphone sends silence: it isn't the user speaking. */
  private quietUntil = 0;
  private node: AudioWorkletNode | null = null;
  private output: Output | null = null;
  private outBus: GainNode | null = null;
  private micLevel: AnalyserNode | null = null;
  private outLevel: AnalyserNode | null = null;
  private samples = new Float32Array(512);
  private playing = false;
  private playHead = 0;
  private sources = new Set<AudioBufferSourceNode>();
  private gate: BargeGate;
  /** Push to talk: Space or the orb is held. */
  private talking = false;

  /**
   * `resuming`: the public id of a past session to continue, else a new one starts.
   * `mode`: how the microphone listens (see `ListenMode`).
   */
  constructor(
    private readonly handlers: VoiceSessionHandlers,
    private readonly resuming: string | null = null,
    private mode: ListenMode = "speakers",
  ) {
    this.gate = new BargeGate({ ...GATE_DEFAULTS, bargeIn: mode === "headset" });
  }

  /** Switch the listening mode while live (the picker next to the orb). */
  setMode(mode: ListenMode): void {
    this.mode = mode;
    this.talking = false;
    this.gate = new BargeGate({ ...GATE_DEFAULTS, bargeIn: mode === "headset" });
  }

  /** Push to talk: open the microphone while held (cutting Jarvis off first). */
  setTalking(on: boolean): void {
    if (on && this.playing) this.interrupt();
    this.talking = on;
  }

  async start(): Promise<void> {
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    this.ctx = ctx;
    const worklet = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(worklet);
    URL.revokeObjectURL(worklet);
    this.node = new AudioWorkletNode(ctx, "jarvis-pcm");
    this.micLevel = analyser(ctx);
    await this.openMic();
    this.output = await echoCancelledOutput(ctx);
    this.outBus = ctx.createGain();
    this.outLevel = analyser(ctx);
    this.outBus.connect(this.output.node);
    this.outBus.connect(this.outLevel);

    const ws = new WebSocket(liveUrl(this.resuming));
    this.ws = ws;
    ws.onmessage = (m) => this.receive(JSON.parse(String(m.data)) as VoiceEvent);
    ws.onclose = () => {
      if (this.ws === ws) this.stop();
    };
    this.node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (ws.readyState !== WebSocket.OPEN || this.muted) return;
      // While Jarvis is heard (and its tail), the gate decides what gets through.
      const latencyMs = ((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * 1000;
      const played = this.rawRms(this.outLevel);
      const captured = performance.now() < this.quietUntil ? new Int16Array(e.data.byteLength / 2) : new Int16Array(e.data);
      // Push to talk: only what is said while held; the silence after ends the turn.
      const frames =
        this.mode === "push_to_talk"
          ? [this.talking ? captured : new Int16Array(captured.length)]
          : this.gate.push(captured, this.playing, performance.now(), played, latencyMs);
      for (const frame of frames) {
        ws.send(JSON.stringify({ type: "input_audio_buffer.append", audio: toBase64(frame.buffer as ArrayBuffer) }));
      }
    };
  }

  stop(): void {
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.silence();
    this.node?.disconnect();
    this.outBus?.disconnect();
    this.output?.close();
    this.output = null;
    this.outBus = null;
    this.micLevel = null;
    this.outLevel = null;
    this.closeMic();
    void this.ctx?.close();
    this.node = null;
    this.ctx = null;
    this.handlers.onClosed();
  }

  /** Cut Jarvis off (the user's "stop" button, or barge-in). */
  interrupt(): void {
    this.silence();
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "response.cancel" }));
    }
  }

  /** How loud the microphone and Jarvis are right now, 0 to 1 (for the orb). */
  levels(): { mic: number; out: number } {
    return { mic: this.rms(this.micLevel), out: this.rms(this.outLevel) };
  }

  /**
   * Pause really turns the microphone off (the browser's indicator too), and
   * resuming turns it back on: so resuming takes the orb, a button or Space,
   * not the voice.
   */
  async setMuted(muted: boolean): Promise<void> {
    if (muted === this.muted) return;
    this.muted = muted;
    if (muted) this.closeMic();
    else if (this.ctx) await this.openMic();
  }

  private async openMic(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.node) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
    });
    // Paused or stopped while the browser was asking: let it go again.
    if (this.muted || this.ctx !== ctx) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.mic = stream;
    this.source = ctx.createMediaStreamSource(stream);
    this.source.connect(this.node);
    if (this.micLevel) this.source.connect(this.micLevel);
  }

  private closeMic(): void {
    this.source?.disconnect();
    this.source = null;
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
  }

  /** A short tone in the session's output: it listens now (opened, or resumed). */
  chime(kind: Earcon): void {
    if (!this.ctx) return;
    // Straight to the speakers, not through the echo-cancelled loopback: that
    // one drops its first moments right after it connects, which is when a
    // session's tone plays. The microphone sends silence meanwhile instead.
    playEarcon(this.ctx, this.ctx.destination, kind);
    this.quietUntil = performance.now() + earconMs(kind) + 200;
  }

  /** Stop Jarvis's audio without asking the service to cancel (it already did). */
  hush(): void {
    this.silence();
  }

  private rms(node: AnalyserNode | null): number {
    return Math.min(1, this.rawRms(node) * 4);
  }

  private rawRms(node: AnalyserNode | null): number {
    if (!node) return 0;
    node.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const v of this.samples) sum += v * v;
    return Math.sqrt(sum / this.samples.length);
  }

  /** Say `text` for the user (a picked suggestion, a canvas's question). */
  say(text: string): boolean {
    this.silence();
    return this.send({ type: "jarvis.say", text });
  }

  /** Send one event to the relay; false when the connection isn't open. */
  send(event: VoiceEvent): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(event));
    return true;
  }

  private receive(event: VoiceEvent): void {
    if (event.type === "input_audio_buffer.speech_started") this.silence();
    if (event.type === "response.audio.delta" && typeof event.delta === "string") {
      this.play(event.delta);
    }
    this.handlers.onEvent(event);
  }

  private play(delta: string): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const samples = pcm16ToFloat(fromBase64(delta));
    if (samples.length === 0) return;
    const buffer = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outBus ?? ctx.destination);
    this.playHead = Math.max(this.playHead, ctx.currentTime);
    src.start(this.playHead);
    this.playHead += buffer.duration;
    this.sources.add(src);
    this.setPlaying(true);
    src.onended = () => {
      this.sources.delete(src);
      if (this.sources.size === 0) this.setPlaying(false);
    };
  }

  /** Tell the page and the relay (its echo guard) when Jarvis is heard. */
  private setPlaying(playing: boolean): void {
    if (playing === this.playing) return;
    this.playing = playing;
    this.handlers.onSpeaking(playing);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "jarvis.playback", playing }));
    }
  }

  private silence(): void {
    for (const src of this.sources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    const wasSpeaking = this.sources.size > 0;
    this.sources.clear();
    this.playHead = 0;
    if (wasSpeaking) this.setPlaying(false);
  }
}
