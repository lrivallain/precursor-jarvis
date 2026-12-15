/**
 * Play Web Audio through WebRTC, so the browser's echo canceller hears it.
 *
 * Chrome's echo cancellation subtracts only what WebRTC plays: audio sent
 * straight to `AudioContext.destination` reaches the microphone untouched,
 * and Jarvis ends up answering its own voice on speakers. Routing the output
 * through a pair of local peer connections and an `<audio>` element makes it
 * WebRTC playout, which the canceller takes as its reference. Everything stays
 * on this machine (host candidates only, no server).
 */

export interface Output {
  /** Connect what should be heard here. */
  node: AudioNode;
  close(): void;
}

function direct(ctx: AudioContext): Output {
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  return { node: gain, close: () => gain.disconnect() };
}

async function connectPair(a: RTCPeerConnection, b: RTCPeerConnection): Promise<void> {
  a.onicecandidate = (e) => {
    if (e.candidate) void b.addIceCandidate(e.candidate).catch(() => undefined);
  };
  b.onicecandidate = (e) => {
    if (e.candidate) void a.addIceCandidate(e.candidate).catch(() => undefined);
  };
  await a.setLocalDescription(await a.createOffer());
  await b.setRemoteDescription(a.localDescription!);
  await b.setLocalDescription(await b.createAnswer());
  await a.setRemoteDescription(b.localDescription!);
}

export async function echoCancelledOutput(ctx: AudioContext): Promise<Output> {
  if (typeof RTCPeerConnection === "undefined") return direct(ctx);
  const sink = ctx.createMediaStreamDestination();
  const sender = new RTCPeerConnection();
  const receiver = new RTCPeerConnection();
  const audio = new Audio();
  audio.autoplay = true;
  const close = () => {
    sink.disconnect();
    sender.close();
    receiver.close();
    audio.srcObject = null;
  };
  try {
    const track = new Promise<MediaStreamTrack>((resolve) => {
      receiver.ontrack = (e) => resolve(e.track);
    });
    for (const t of sink.stream.getAudioTracks()) sender.addTrack(t, sink.stream);
    await connectPair(sender, receiver);
    const remote = await Promise.race([
      track,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
    ]);
    if (!remote) throw new Error("loopback did not connect");
    audio.srcObject = new MediaStream([remote]);
    await audio.play();
    return { node: sink, close };
  } catch (e) {
    console.warn("Jarvis: echo-cancelled playback unavailable, playing directly", e);
    close();
    return direct(ctx);
  }
}
