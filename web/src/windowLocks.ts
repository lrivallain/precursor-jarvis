/**
 * One voice session, and one ear for the wake word, across the app's windows.
 *
 * Web Locks are shared by every tab and window of the origin and released when
 * one closes or crashes, so a window that went away never leaves a session
 * "taken". Without them (an old browser), each window acts alone, as before.
 */

const SESSION = "precursor.jarvis.session";
const EAR = "precursor.jarvis.ear";

function locks(): LockManager | null {
  return typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : null;
}

/**
 * Take the voice session for this window: the release, or null when another
 * window has a session open.
 */
export function takeSession(): Promise<(() => void) | null> {
  const manager = locks();
  if (!manager) return Promise.resolve(() => {});
  return new Promise((resolve) => {
    void manager.request(SESSION, { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(null);
        return undefined;
      }
      // Held until released: the promise the lock waits on.
      return new Promise<void>((release) => resolve(release));
    });
  });
}

/** Whether a voice session is open in some window (this one included). */
export async function sessionOpen(): Promise<boolean> {
  const state = await locks()?.query();
  return Boolean(state?.held?.some((l) => l.name === SESSION));
}

/**
 * Run `listen` while this window has the ear; it returns its own stop. Waits
 * for the ear while another window listens. The returned function gives up
 * (stops listening, or stops waiting).
 */
export function withEar(listen: () => () => void): () => void {
  const manager = locks();
  if (!manager) return listen();
  const abort = new AbortController();
  let release = () => {};
  const done = new Promise<void>((r) => (release = r));
  manager
    .request(EAR, { signal: abort.signal }, async () => {
      const stop = listen();
      await done;
      stop();
    })
    .catch(() => {
      // Aborted while waiting: nothing was started.
    });
  return () => {
    abort.abort();
    release();
  };
}
