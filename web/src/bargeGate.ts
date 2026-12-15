/**
 * The microphone while Jarvis talks: only the user's voice gets through.
 *
 * On speakers, the browser's echo cancellation leaves a residue of Jarvis's
 * voice. Voice Live hears it as the user starting to talk, cuts Jarvis off
 * and answers the fragment: Jarvis talks to itself. So while Jarvis is heard
 * (and a moment after, for the room's tail), the gate sends silence unless
 * the microphone rises well above the echo it has been measuring (shut for
 * the first moments of each turn, to measure it): the user talking over
 * Jarvis. Then it opens, with the last few hundred milliseconds
 * so the first syllables still reach the service, and stays open while the
 * user keeps talking.
 */

export interface GateOptions {
  /** The lowest level that counts as the user's voice (RMS, 0 to 1). */
  min: number;
  /** How far above the measured echo the voice must rise. */
  factor: number;
  /** Loud frames in a row before the gate opens (20 ms each). */
  onsetFrames: number;
  /** How long the gate stays open after the last loud frame, ms. */
  holdMs: number;
  /** How long after Jarvis stops the gate still guards, ms. */
  tailMs: number;
  /** Frames sent ahead of the opening (20 ms each). */
  prerollFrames: number;
  /** At the start of each of Jarvis's turns, the echo is measured this long and the gate stays shut, ms. */
  calibrateMs: number;
}

export const GATE_DEFAULTS: GateOptions = {
  min: 0.02,
  factor: 4,
  onsetFrames: 3,
  holdMs: 1200,
  tailMs: 400,
  prerollFrames: 15,
  calibrateMs: 300,
};

export function rms(frame: Int16Array): number {
  if (frame.length === 0) return 0;
  let sum = 0;
  for (const v of frame) sum += v * v;
  return Math.sqrt(sum / frame.length) / 32768;
}

export class BargeGate {
  private floor = 0.002;
  private loud = 0;
  private openUntil = 0;
  private guardUntil = 0;
  private calibrateUntil = 0;
  private preroll: Int16Array[] = [];

  constructor(private readonly opts: GateOptions = GATE_DEFAULTS) {}

  /** The frames to send for one captured `frame`, given whether Jarvis is playing. */
  push(frame: Int16Array, playing: boolean, now: number): Int16Array[] {
    if (playing) {
      if (now >= this.guardUntil) this.calibrateUntil = now + this.opts.calibrateMs;
      this.guardUntil = now + this.opts.tailMs;
    }
    if (now >= this.guardUntil) {
      this.reset();
      return [frame];
    }
    const level = rms(frame);
    if (now < this.calibrateUntil) {
      this.floor += (level - this.floor) * 0.3;
      this.keep(frame);
      return [new Int16Array(frame.length)];
    }
    const threshold = Math.max(this.opts.min, this.opts.factor * this.floor);
    const isLoud = level > threshold;
    if (now < this.openUntil) {
      if (isLoud) this.openUntil = now + this.opts.holdMs;
      return [frame];
    }
    if (isLoud) {
      this.loud += 1;
    } else {
      this.loud = 0;
      // The echo's level, followed up quickly and down slowly.
      const rate = level > this.floor ? 0.2 : 0.02;
      this.floor += (level - this.floor) * rate;
    }
    this.keep(frame);
    if (this.loud >= this.opts.onsetFrames) {
      this.openUntil = now + this.opts.holdMs;
      const out = this.preroll;
      this.preroll = [];
      this.loud = 0;
      return out;
    }
    return [new Int16Array(frame.length)];
  }

  /** Whether the gate is letting the user through over Jarvis right now. */
  isOpen(now: number): boolean {
    return now < this.openUntil;
  }

  private keep(frame: Int16Array): void {
    this.preroll.push(frame);
    if (this.preroll.length > this.opts.prerollFrames) this.preroll.shift();
  }

  private reset(): void {
    this.loud = 0;
    this.openUntil = 0;
    this.preroll = [];
  }
}
