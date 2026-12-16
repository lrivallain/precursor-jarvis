/**
 * openWakeWord's streaming pipeline, without the models (pure, tested).
 *
 * 16 kHz audio comes in 80 ms chunks. Each chunk, with 30 ms of the previous
 * one for context, gives 8 mel frames; the last 76 frames give one 96-value
 * embedding; the last 16 embeddings give the wake word's score. This mirrors
 * `openwakeword.utils.AudioFeatures` so the pretrained models see what they
 * were trained on.
 */

export const WAKE_SAMPLE_RATE = 16000;
/** 80 ms at 16 kHz: what the models step by. */
export const CHUNK = 1280;
/** The mel model's overlap with the previous chunk (3 hops of 160 samples). */
const MEL_CONTEXT = 480;
export const MEL_BINS = 32;
export const MEL_WINDOW = 76;
export const EMBEDDING = 96;
export const EMBEDDING_WINDOW = 16;
/** openWakeWord ignores the first scores while its buffers fill. */
const WARMUP_SCORES = 5;

/** The three models, as functions (onnxruntime in the page, fakes in tests). */
export interface WakeModels {
  /** Raw int16 sample values as floats → mel frames, `MEL_BINS` values each, flat. */
  mel(audio: Float32Array): Promise<Float32Array>;
  /** `MEL_WINDOW` × `MEL_BINS` frames, flat → one embedding. */
  embed(frames: Float32Array): Promise<Float32Array>;
  /** `EMBEDDING_WINDOW` × `EMBEDDING` values, flat → the wake word's score, 0 to 1. */
  score(features: Float32Array): Promise<number>;
}

export class WakeStream {
  private raw = new Float32Array(MEL_CONTEXT);
  private pending: number[] = [];
  // openWakeWord starts its mel buffer full of ones.
  private mel: Float32Array[] = Array.from({ length: MEL_WINDOW }, () => new Float32Array(MEL_BINS).fill(1));
  private embeddings: Float32Array[] = [];
  private scores = 0;

  constructor(private readonly models: WakeModels) {}

  /** Feed microphone samples; the scores of every chunk they complete. */
  async push(samples: Int16Array): Promise<number[]> {
    for (const s of samples) this.pending.push(s);
    const out: number[] = [];
    while (this.pending.length >= CHUNK) {
      const chunk = this.pending.splice(0, CHUNK);
      const score = await this.step(Float32Array.from(chunk));
      if (score !== null) out.push(score);
    }
    return out;
  }

  private async step(chunk: Float32Array): Promise<number | null> {
    const audio = new Float32Array(MEL_CONTEXT + CHUNK);
    audio.set(this.raw);
    audio.set(chunk, MEL_CONTEXT);
    this.raw = chunk.slice(CHUNK - MEL_CONTEXT);

    const frames = await this.models.mel(audio);
    for (let i = 0; i + MEL_BINS <= frames.length; i += MEL_BINS) {
      // The model's raw output, scaled the way openWakeWord does.
      this.mel.push(frames.slice(i, i + MEL_BINS).map((x) => x / 10 + 2));
    }
    this.mel = this.mel.slice(-MEL_WINDOW);

    this.embeddings.push(await this.models.embed(flatten(this.mel)));
    this.embeddings = this.embeddings.slice(-EMBEDDING_WINDOW);
    if (this.embeddings.length < EMBEDDING_WINDOW) return null;

    const score = await this.models.score(flatten(this.embeddings));
    this.scores += 1;
    return this.scores <= WARMUP_SCORES ? 0 : score;
  }
}

function flatten(rows: Float32Array[]): Float32Array {
  const width = rows[0]?.length ?? 0;
  const out = new Float32Array(rows.length * width);
  rows.forEach((row, i) => out.set(row, i * width));
  return out;
}

/** Whether a score wakes the assistant: above the threshold, once per cooldown. */
export class WakeTrigger {
  private last = -Infinity;

  constructor(
    private readonly threshold = 0.5,
    private readonly cooldownMs = 2000,
  ) {}

  hit(score: number, now: number): boolean {
    if (score < this.threshold || now - this.last < this.cooldownMs) return false;
    this.last = now;
    return true;
  }
}
