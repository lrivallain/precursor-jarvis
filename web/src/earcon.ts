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

/** A mono 16-bit PCM WAV file of `samples` (pure, tested). */
export function wavBytes(samples: Float32Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const data = samples.length * 2;
  const out = new DataView(new ArrayBuffer(44 + data));
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + data, true);
  text(8, "WAVE");
  text(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true); // PCM
  out.setUint16(22, 1, true); // mono
  out.setUint32(24, sampleRate, true);
  out.setUint32(28, sampleRate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, data, true);
  samples.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return new Uint8Array(out.buffer);
}

const RATE = 24000;
const urls = new Map<Earcon, string>();

function urlOf(kind: Earcon): string {
  let url = urls.get(kind);
  if (!url) {
    // Full scale in the file; the element's volume sets how loud.
    const wav = wavBytes(earconSamples(kind, RATE, 0.9), RATE);
    url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
    urls.set(kind, url);
  }
  return url;
}

// The "Sons" setting: off, no tone plays (but the tuner's own buttons).
let enabled = true;
export function setTonesEnabled(on: boolean): void {
  enabled = on;
}

/** How the last tone went, for the tuner: "joué", or why not. */
let last = "aucun son joué";
export function lastToneResult(): string {
  return last;
}

/**
 * Play a tone now, at the set volume. Through an <audio> element, as the
 * assistant's voice is: Web Audio's own output skips what redirects a page's
 * media elsewhere (Remote Desktop's multimedia redirection), and the tone
 * would play on the remote machine.
 */
export function playEarcon(kind: Earcon, volume = toneVolume(), force = false): void {
  if (!enabled && !force) {
    last = "sons désactivés dans les réglages";
    return;
  }
  try {
    const audio = new Audio(urlOf(kind));
    audio.volume = Math.min(1, Math.max(0, volume / 0.9));
    audio.play().then(
      () => (last = `joué (${kind})`),
      (e: unknown) => (last = `bloqué : ${e instanceof Error ? e.message : String(e)}`),
    );
  } catch (e) {
    last = `indisponible : ${e instanceof Error ? e.message : String(e)}`;
  }
}
