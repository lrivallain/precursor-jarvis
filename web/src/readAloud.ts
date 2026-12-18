/**
 * "Lire avec Jarvis": any reply read aloud in the assistant's voice, without a
 * voice session. The backend synthesises the reply's speakable text as MP3;
 * the page plays it through an <audio> element, like the tones, because Remote
 * Desktop's multimedia redirection forwards media elements, not Web Audio.
 *
 * One reading at a time in the window: starting another stops the first, and
 * clicking the one that plays stops it.
 */

/** Whether a reply's markdown has words to say once code blocks (canvases too) are left out. */
export function hasWords(markdown: string): boolean {
  const withoutCode = markdown.replace(/```[\s\S]*?(```|$)/g, " ");
  return /[\p{L}\p{N}]/u.test(withoutCode);
}

export interface Playback {
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: "ended" | "error", listener: () => void): void;
  src: string;
}

type Listener = () => void;

export class ReadAloud {
  /** The public id of the message being read, if any. */
  private current: string | null = null;
  private audio: Playback | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(
    /** Posts the text; answers where the audio is. */
    private readonly create: (text: string) => Promise<{ url: string }>,
    private readonly element: () => Playback = () => new Audio(),
  ) {}

  get playing(): string | null {
    return this.current;
  }

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** Read `message`, or stop it when it is the one being read. Returns once it started. */
  async toggle(message: { publicId: string; content: string }): Promise<void> {
    if (this.current === message.publicId) {
      this.stop();
      return;
    }
    this.stop();
    this.set(message.publicId);
    try {
      const { url } = await this.create(message.content);
      if (this.current !== message.publicId) return; // stopped, or another started
      const audio = this.element();
      const done = () => {
        if (this.audio === audio) this.stop();
      };
      audio.addEventListener("ended", done);
      audio.addEventListener("error", () => {
        if (this.audio === audio) console.warn("Jarvis: the reading could not be played");
        done();
      });
      audio.src = url;
      this.audio = audio;
      await audio.play();
    } catch (err) {
      console.warn("Jarvis: the reading failed", err);
      if (this.current === message.publicId) this.stop();
    }
  }

  stop(): void {
    const audio = this.audio;
    this.audio = null;
    if (audio) {
      audio.pause();
      audio.src = "";
    }
    this.set(null);
  }

  private set(playing: string | null): void {
    if (this.current === playing) return;
    this.current = playing;
    for (const fn of this.listeners) fn();
  }
}
