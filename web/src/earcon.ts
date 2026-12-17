/**
 * Short tones that say what the assistant can't say yet: the wake word was
 * heard, or it is listening now (a session opened, or a pause ended).
 */

export type Earcon = "wake" | "ready";

/** Each tone's notes: frequency in Hz and length in seconds. */
const NOTES: Record<Earcon, [number, number][]> = {
  wake: [[880, 0.09]],
  ready: [
    [660, 0.09],
    [990, 0.14],
  ],
};

const GAP = 0.03;
const VOLUME = 0.18;

/** The tone as samples (pure, tested): soft attack and release, no click. */
export function earconSamples(kind: Earcon, sampleRate: number): Float32Array<ArrayBuffer> {
  const notes = NOTES[kind];
  const total = notes.reduce((t, [, d]) => t + d + GAP, 0);
  const out = new Float32Array(Math.ceil(total * sampleRate));
  let start = 0;
  for (const [freq, duration] of notes) {
    const n = Math.floor(duration * sampleRate);
    const fade = Math.floor(0.012 * sampleRate);
    for (let i = 0; i < n; i++) {
      const envelope = Math.min(1, i / fade, (n - i) / fade);
      out[start + i] = VOLUME * envelope * Math.sin((2 * Math.PI * freq * i) / sampleRate);
    }
    start += n + Math.floor(GAP * sampleRate);
  }
  return out;
}

/** How long a tone lasts, in milliseconds. */
export function earconMs(kind: Earcon): number {
  return NOTES[kind].reduce((t, [, d]) => t + (d + GAP) * 1000, 0);
}

/** Play a tone into `destination` of `ctx` now. */
export function playEarcon(ctx: BaseAudioContext, destination: AudioNode, kind: Earcon): void {
  const samples = earconSamples(kind, ctx.sampleRate);
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.copyToChannel(samples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(destination);
  src.start();
}

/** Play a tone outside a session (the wake word heard, before one opens). */
export function playEarconAlone(kind: Earcon): void {
  try {
    const ctx = new AudioContext();
    playEarcon(ctx, ctx.destination, kind);
    window.setTimeout(() => void ctx.close(), earconMs(kind) + 200);
  } catch {
    // No audio: the dock still shows the session opening.
  }
}
