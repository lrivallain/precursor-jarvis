import { describe, expect, it, vi } from "vitest";
import { ReadAloud, hasWords, type Playback } from "./readAloud";

describe("hasWords", () => {
  it("reads words, not code blocks or canvases", () => {
    expect(hasWords("Bonjour **toi**")).toBe(true);
    expect(hasWords("```py\nprint(1)\n```")).toBe(false);
    expect(hasWords('```canvas\n{"path": "a.html"}\n```\n')).toBe(false);
    expect(hasWords("```py\nx = 1")).toBe(false); // a block cut short
    expect(hasWords("```\nx\n```\nEt voilà.")).toBe(true);
    expect(hasWords("  \n---\n")).toBe(false);
  });
});

class FakeAudio implements Playback {
  src = "";
  paused = true;
  private handlers: Record<string, (() => void)[]> = {};
  play = vi.fn(async () => {
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  addEventListener(type: "ended" | "error", fn: () => void): void {
    (this.handlers[type] ??= []).push(fn);
  }
  fire(type: "ended" | "error"): void {
    for (const fn of this.handlers[type] ?? []) fn();
  }
}

function setup() {
  const elements: FakeAudio[] = [];
  const create = vi.fn(async (text: string) => ({ url: `/audio/${text}` }));
  const reader = new ReadAloud(create, () => {
    const audio = new FakeAudio();
    elements.push(audio);
    return audio;
  });
  return { reader, create, elements };
}

const a = { publicId: "m-a", content: "A" };
const b = { publicId: "m-b", content: "B" };

describe("ReadAloud", () => {
  it("plays a message's audio through an element, and says which one it reads", async () => {
    const { reader, elements } = setup();
    const changed = vi.fn();
    reader.subscribe(changed);
    await reader.toggle(a);
    expect(reader.playing).toBe("m-a");
    expect(elements[0].src).toBe("/audio/A");
    expect(elements[0].play).toHaveBeenCalled();
    expect(changed).toHaveBeenCalled();
  });

  it("stops on a second click on the same message", async () => {
    const { reader, elements } = setup();
    await reader.toggle(a);
    await reader.toggle(a);
    expect(reader.playing).toBeNull();
    expect(elements[0].pause).toHaveBeenCalled();
    expect(elements).toHaveLength(1);
  });

  it("stops the first reading when another starts", async () => {
    const { reader, elements } = setup();
    await reader.toggle(a);
    await reader.toggle(b);
    expect(elements[0].paused).toBe(true);
    expect(reader.playing).toBe("m-b");
  });

  it("drops a reading stopped before its audio was ready", async () => {
    const { reader, create, elements } = setup();
    let answer: (v: { url: string }) => void = () => {};
    create.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const pending = reader.toggle(a);
    reader.stop();
    answer({ url: "/audio/A" });
    await pending;
    expect(elements).toHaveLength(0);
    expect(reader.playing).toBeNull();
  });

  it("is done when the audio ends or fails", async () => {
    const { reader, elements } = setup();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await reader.toggle(a);
    elements[0].fire("ended");
    expect(reader.playing).toBeNull();
    await reader.toggle(b);
    elements[1].fire("error");
    expect(reader.playing).toBeNull();
  });

  it("is done when the text can't be posted", async () => {
    const { reader, create } = setup();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    create.mockRejectedValueOnce(new Error("Nothing to read"));
    await reader.toggle(a);
    expect(reader.playing).toBeNull();
  });
});
