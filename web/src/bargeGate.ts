/**
 * The microphone while Jarvis talks.
 *
 * On speakers, the echo canceller leaves a residue of Jarvis's voice (and none
 * at all of what Jarvis reads with Azure speech synthesis, which Voice Live's
 * own canceller never played). Voice Live hears it as the user talking, cuts
 * Jarvis off and answers the fragment: Jarvis talks to itself.
 *
 * By default the gate is half-duplex: while Jarvis is heard, and a tail after
 * (the room, and the output's own latency), only silence is sent. The user
 * interrupts with the orb, not the voice. With `bargeIn` (a headset), the
 * user's voice still gets through over Jarvis: the gate predicts the echo from
 * what is being played (`reference`, its level over the last few hundred ms,
 * times the room's measured gain) and opens only for a voice well above that
 * prediction, with the last few hundred milliseconds so the first syllables
 * still reach the service.
 */

export interface GateOptions {
  /** Let the user's voice through over Jarvis (a headset); else half-duplex. */
  bargeIn: boolean;
  /** The lowest level that counts as the user's voice (RMS, 0 to 1). */
  min: number;
  /** How far above the predicted echo the voice must rise. */
  factor: number;
  /** Loud frames in a row before the gate opens (20 ms each). */
  onsetFrames: number;
  /** How long the gate stays open after the last loud frame, ms. */
  holdMs: number;
  /** How long after Jarvis stops the gate still guards, ms (plus the output latency). */
  tailMs: number;
  /** Frames sent ahead of the opening (20 ms each). */
  prerollFrames: number;
  /** How far back the played level is looked at for the echo (its delay), in frames. */
  echoFrames: number;
}

export const GATE_DEFAULTS: GateOptions = {
  bargeIn: false,
  min: 0.02,
  factor: 3,
  onsetFrames: 4,
  holdMs: 1200,
  tailMs: 800,
  prerollFrames: 15,
  echoFrames: 30,
};

export function rms(frame: Int16Array): number {
  if (frame.length === 0) return 0;
  let sum = 0;
  for (const v of frame) sum += v * v;
  return Math.sqrt(sum / frame.length) / 32768;
}

export class BargeGate {
  /** Echo level per unit of played level (the room and the canceller). */
  private gain = 0.3;
  private loud = 0;
  private openUntil = 0;
  private guardUntil = 0;
  private preroll: Int16Array[] = [];
  private played: number[] = [];

  constructor(private readonly opts: GateOptions = GATE_DEFAULTS) {}

  /**
   * The frames to send for one captured `frame`, given whether Jarvis is
   * playing, the level being played now (`reference`, RMS 0 to 1) and the
   * output's latency in ms.
   */
  push(frame: Int16Array, playing: boolean, now: number, reference = 0, latencyMs = 0): Int16Array[] {
    this.played.push(reference);
    if (this.played.length > this.opts.echoFrames) this.played.shift();
    if (playing) this.guardUntil = now + this.opts.tailMs + latencyMs;
    if (now >= this.guardUntil) {
      this.reset();
      return [frame];
    }
    if (!this.opts.bargeIn) return [new Int16Array(frame.length)];
    const level = rms(frame);
    const echo = this.gain * Math.max(...this.played);
    const threshold = Math.max(this.opts.min, this.opts.factor * echo);
    const isLoud = level > threshold;
    if (now < this.openUntil) {
      if (isLoud) this.openUntil = now + this.opts.holdMs;
      return [frame];
    }
    if (isLoud) {
      this.loud += 1;
    } else {
      this.loud = 0;
      this.learn(level);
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

  /** The room's echo gain, from a frame taken as echo: up at once, down slowly. */
  private learn(level: number): void {
    const loudest = Math.max(...this.played);
    if (loudest < 0.01) return;
    const seen = Math.min(level / loudest, 2);
    this.gain = seen > this.gain ? seen : this.gain + (seen - this.gain) * 0.01;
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
