/**
 * Short tones that say what the assistant can't say yet: the wake word was
 * heard, it listens now, it is paused, the session is over.
 */

export type Earcon = "wake" | "ready" | "pause" | "end";

/** Each tone's notes: frequency in Hz and length in seconds. */
const NOTES: Record<Earcon, [number, number][]> = {
  wake: [[880, 0.09]],
  ready: [
    [660, 0.09],
    [990, 0.14],
  ],
  pause: [
    [880, 0.09],
    [660, 0.12],
  ],
  end: [
    [660, 0.09],
    [440, 0.16],
  ],
};

export const EARCONS: { kind: Earcon; label: string }[] = [
  { kind: "wake", label: "Réveil" },
  { kind: "ready", label: "Écoute" },
  { kind: "pause", label: "Pause" },
  { kind: "end", label: "Fin" },
];

const GAP = 0.03;
const VOLUME_KEY = "precursor.jarvis.toneVolume";
export const DEFAULT_VOLUME = 0.3;

/** The tones' volume, 0 to 1 (kept in this browser). */
export function toneVolume(): number {
  const raw = globalThis.localStorage?.getItem(VOLUME_KEY);
  const stored = raw === null || raw === undefined ? NaN : Number(raw);
  return Number.isFinite(stored) ? Math.min(1, Math.max(0, stored)) : DEFAULT_VOLUME;
}

export function setToneVolume(volume: number): void {
  localStorage.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
}

/** The tone as samples (pure, tested): soft attack and release, no click. */
export function earconSamples(kind: Earcon, sampleRate: number, volume: number): Float32Array<ArrayBuffer> {
  const notes = NOTES[kind];
  const total = notes.reduce((t, [, d]) => t + d + GAP, 0);
  const out = new Float32Array(Math.ceil(total * sampleRate));
  let start = 0;
  for (const [freq, duration] of notes) {
    const n = Math.floor(duration * sampleRate);
    const fade = Math.floor(0.012 * sampleRate);
    for (let i = 0; i < n; i++) {
      const envelope = Math.min(1, i / fade, (n - i) / fade);
      out[start + i] = volume * envelope * Math.sin((2 * Math.PI * freq * i) / sampleRate);
    }
    start += n + Math.floor(GAP * sampleRate);
  }
  return out;
}

/** How long a tone lasts, in milliseconds. */
export function earconMs(kind: Earcon): number {
  return NOTES[kind].reduce((t, [, d]) => t + (d + GAP) * 1000, 0);
}

// One context for every tone of the page, kept running: a fresh one per tone
// may start suspended, or drop its first moments while the device wakes up.
let shared: AudioContext | null = null;

/** The tones' audio context, for the tuner to show its state. */
export function toneContext(): AudioContext | null {
  return shared;
}

/** Play a tone now, at the set volume. */
export function playEarcon(kind: Earcon, volume = toneVolume()): void {
  try {
    shared ??= new AudioContext();
    const ctx = shared;
    if (ctx.state === "suspended") void ctx.resume();
    const samples = earconSamples(kind, ctx.sampleRate, volume);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    // A hair late, so a context just resumed doesn't clip the start.
    src.start(ctx.currentTime + 0.05);
  } catch (e) {
    console.warn("Jarvis: tone unavailable", e);
  }
}
