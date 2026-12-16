/**
 * The wake word heard in the page: the microphone at 16 kHz through
 * openWakeWord's models on onnxruntime-web. Nothing leaves the page; the
 * server only serves the runtime and the models (`/api/jarvis/wakeword/files`).
 */
import { captureWorklet } from "./pcm";
import { CHUNK, EMBEDDING, EMBEDDING_WINDOW, MEL_BINS, MEL_WINDOW, WAKE_SAMPLE_RATE, WakeStream, WakeTrigger, type WakeModels } from "./wakeStream";

export const WAKE_FILES = "/api/jarvis/wakeword/files/";

/** The parts of onnxruntime-web this uses (it is loaded at runtime, not bundled). */
interface OrtTensor {
  data: Float32Array;
}
interface OrtSession {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
}
interface Ort {
  env: { wasm: { wasmPaths: string; numThreads: number } };
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => OrtTensor;
  InferenceSession: { create(url: string): Promise<OrtSession> };
}

let ortLoading: Promise<Ort> | null = null;

function loadOrt(): Promise<Ort> {
  ortLoading ??= import(/* @vite-ignore */ `${WAKE_FILES}ort.wasm.bundle.min.mjs`).then((mod: Ort) => {
    mod.env.wasm.wasmPaths = WAKE_FILES;
    // Threads need a cross-origin isolated page, which Precursor isn't.
    mod.env.wasm.numThreads = 1;
    return mod;
  });
  ortLoading.catch(() => (ortLoading = null));
  return ortLoading;
}

/** The three models of one wake word, loaded once per page. */
const modelsLoading = new Map<string, Promise<WakeModels>>();

function loadModels(modelFile: string): Promise<WakeModels> {
  let found = modelsLoading.get(modelFile);
  if (!found) {
    found = (async () => {
      const ort = await loadOrt();
      const [mel, embed, wake] = await Promise.all(
        ["melspectrogram.onnx", "embedding_model.onnx", modelFile].map((f) => ort.InferenceSession.create(WAKE_FILES + f)),
      );
      const run = async (s: OrtSession, data: Float32Array, dims: number[]) =>
        (await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", data, dims) }))[s.outputNames[0]].data;
      return {
        mel: (audio) => run(mel, audio, [1, audio.length]),
        embed: (frames) => run(embed, frames, [1, MEL_WINDOW, MEL_BINS, 1]),
        score: async (features) => (await run(wake, features, [1, EMBEDDING_WINDOW, EMBEDDING]))[0],
      } satisfies WakeModels;
    })();
    found.catch(() => modelsLoading.delete(modelFile));
    modelsLoading.set(modelFile, found);
  }
  return found;
}

/** The model file of a wake word setting ("hey_jarvis" → "hey_jarvis_v0.1.onnx"). */
export function modelFile(key: string): string {
  return `${key}_v0.1.onnx`;
}

export type WakeState = "loading" | "listening" | "blocked" | "error";

/** Listens for one wake word until stopped; `onWake` runs on each detection. */
export class WakeDetector {
  private ctx: AudioContext | null = null;
  private mic: MediaStream | null = null;
  private stopped = false;
  private unblock: (() => void) | null = null;

  constructor(
    private readonly key: string,
    private readonly onWake: () => void,
    private readonly onState: (state: WakeState, detail?: string) => void,
  ) {}

  async start(): Promise<void> {
    this.onState("loading");
    try {
      const models = await loadModels(modelFile(this.key));
      if (this.stopped) return;
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (this.stopped) return mic.getTracks().forEach((t) => t.stop());
      this.mic = mic;
      const ctx = new AudioContext({ sampleRate: WAKE_SAMPLE_RATE });
      this.ctx = ctx;
      const url = URL.createObjectURL(new Blob([captureWorklet(CHUNK, "jarvis-wake")], { type: "text/javascript" }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      if (this.stopped) return;
      const node = new AudioWorkletNode(ctx, "jarvis-wake");
      ctx.createMediaStreamSource(mic).connect(node);
      const stream = new WakeStream(models);
      const trigger = new WakeTrigger();
      // localStorage["precursor.jarvis.wakeDebug"] = "1": scores in the console, to tune.
      const debug = localStorage.getItem("precursor.jarvis.wakeDebug") === "1";
      // One chunk at a time: inference may be slower than a chunk on a weak device.
      let queue = Promise.resolve();
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        const samples = new Int16Array(e.data);
        queue = queue.then(async () => {
          if (this.stopped) return;
          for (const score of await stream.push(samples)) {
            if (debug && score > 0.05) console.debug(`Jarvis wake score ${score.toFixed(3)}`);
            if (trigger.hit(score, performance.now()) && !this.stopped) this.onWake();
          }
        });
      };
      this.watchAutoplay(ctx);
    } catch (e) {
      if (!this.stopped) this.onState("error", e instanceof Error ? e.message : String(e));
    }
  }

  /** Without a click on the page yet, the browser keeps audio suspended: wait for one. */
  private watchAutoplay(ctx: AudioContext): void {
    if (ctx.state === "running") return this.onState("listening");
    this.onState("blocked");
    const resume = () => {
      void ctx.resume().then(() => !this.stopped && this.onState("listening"));
    };
    window.addEventListener("pointerdown", resume, { once: true });
    window.addEventListener("keydown", resume, { once: true });
    this.unblock = () => {
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
    };
  }

  stop(): void {
    this.stopped = true;
    this.unblock?.();
    this.mic?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.mic = null;
    this.ctx = null;
  }
}
