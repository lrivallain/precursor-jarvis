import { describe, expect, it } from "vitest";
import { CHUNK, EMBEDDING, EMBEDDING_WINDOW, MEL_BINS, MEL_WINDOW, WakeStream, WakeTrigger, type WakeModels } from "./wakeStream";

/** Fake models that record what they are given; each chunk gives 8 mel frames. */
function fakes(scoreOf: (call: number) => number = () => 0.9) {
  const seen = { mel: [] as number[], embed: [] as number[], score: [] as number[] };
  let calls = 0;
  const models: WakeModels = {
    mel: async (audio) => {
      seen.mel.push(audio.length);
      return new Float32Array(8 * MEL_BINS).fill(10); // scaled to 10 / 10 + 2 = 3
    },
    embed: async (frames) => {
      seen.embed.push(frames.length);
      return new Float32Array(EMBEDDING).fill(frames[frames.length - 1]);
    },
    score: async (features) => {
      seen.score.push(features.length);
      return scoreOf(calls++);
    },
  };
  return { models, seen };
}

describe("WakeStream", () => {
  it("steps by 80 ms chunks, with 30 ms of context for the mel model", async () => {
    const { models, seen } = fakes();
    const stream = new WakeStream(models);
    expect(await stream.push(new Int16Array(CHUNK - 1))).toEqual([]);
    expect(seen.mel).toEqual([]);
    await stream.push(new Int16Array(1 + CHUNK));
    expect(seen.mel).toEqual([480 + CHUNK, 480 + CHUNK]);
    expect(seen.embed).toEqual([MEL_WINDOW * MEL_BINS, MEL_WINDOW * MEL_BINS]);
  });

  it("scores once 16 embeddings are in, and ignores the first five scores", async () => {
    const { models, seen } = fakes(() => 0.9);
    const stream = new WakeStream(models);
    const scores = await stream.push(new Int16Array(CHUNK * (EMBEDDING_WINDOW + 6)));
    expect(seen.score.every((n) => n === EMBEDDING_WINDOW * EMBEDDING)).toBe(true);
    expect(scores).toEqual([0, 0, 0, 0, 0, 0.9, 0.9]);
  });

  it("scales the mel frames the way openWakeWord does", async () => {
    const { models } = fakes();
    const embeds: Float32Array[] = [];
    const stream = new WakeStream({ ...models, embed: async (f) => (embeds.push(f), new Float32Array(EMBEDDING)) });
    await stream.push(new Int16Array(CHUNK));
    // The newest frame (last in the window) is the model's 10, as 10 / 10 + 2.
    expect(embeds[0][embeds[0].length - 1]).toBe(3);
    // The oldest are the buffer's starting ones.
    expect(embeds[0][0]).toBe(1);
  });
});

describe("WakeTrigger", () => {
  it("fires above the threshold, once per cooldown", () => {
    const t = new WakeTrigger(0.5, 2000);
    expect(t.hit(0.4, 0)).toBe(false);
    expect(t.hit(0.8, 100)).toBe(true);
    expect(t.hit(0.9, 1500)).toBe(false);
    expect(t.hit(0.9, 2200)).toBe(true);
  });
});
