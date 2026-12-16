/** PCM16 and base64 helpers for the Voice Live audio stream (pure, tested). */

export const SAMPLE_RATE = 24000;
/** 20 ms at 24 kHz. */
export const FRAME_SAMPLES = 480;

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function fromBase64(str: string): ArrayBuffer {
  const s = atob(str);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes.buffer;
}

export function pcm16ToFloat(buf: ArrayBuffer): Float32Array<ArrayBuffer> {
  const i16 = new Int16Array(buf);
  const out = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i++) out[i] = i16[i] / 0x8000;
  return out;
}

/**
 * A capture worklet: the microphone as frames of `frame` PCM16 samples, posted
 * as ArrayBuffers, registered under `name`.
 */
export function captureWorklet(frame: number, name: string): string {
  return `
class Pcm extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Int16Array(${frame}); this.n = 0; }
  process(inputs) {
    const ch = inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === ${frame}) { this.port.postMessage(this.buf.buffer.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor(${JSON.stringify(name)}, Pcm);`;
}

/** The session's capture worklet: 20 ms frames at 24 kHz. */
export const CAPTURE_WORKLET = captureWorklet(FRAME_SAMPLES, "jarvis-pcm");
