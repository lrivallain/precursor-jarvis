"""Latency per model: stream a spoken French question in real time, time the answer.

end of speech -> speech_stopped (turn detection) -> first audio delta (what the user waits for).
"""

from __future__ import annotations

import asyncio
import base64
import json
import sys
import time
from pathlib import Path

import websockets

from common import token, url
from session_config import session

QUESTION = "q2.pcm"
CHUNK = 24000 * 2 // 50  # 20 ms of PCM16 24 kHz mono
MODELS = sys.argv[1:] or [
    "gpt-realtime",
    "gpt-realtime-mini",
    "gpt-realtime-2.1-mini",
    "azure-realtime",
    "microsoft-realtime-flash-1",
    "gpt-4.1-mini",
]


async def run(model: str, question: bytes, bearer: str) -> dict:
    t: dict[str, float] = {}
    heard, said = "", ""
    kinds: dict[str, int] = {}
    async with websockets.connect(
        url(model), additional_headers={"Authorization": f"Bearer {bearer}"}, max_size=None
    ) as ws:
        await ws.send(json.dumps({"type": "session.update", "session": session(model)}))
        while True:
            ev = json.loads(await ws.recv())
            if ev["type"] == "session.updated":
                break
            if ev["type"] == "error":
                return {"model": model, "error": ev["error"].get("message", ev)}

        async def feed() -> None:
            audio = question + b"\0" * (24000 * 2 * 8)  # the question, then 8 s of silence
            start = time.perf_counter()
            for i in range(0, len(audio), CHUNK):
                if i >= len(question) and "end" not in t:
                    t["end"] = time.perf_counter()
                piece = audio[i : i + CHUNK]
                await ws.send(json.dumps({"type": "input_audio_buffer.append", "audio": base64.b64encode(piece).decode()}))
                # Real time: never ahead of the clock.
                await asyncio.sleep(max(0.0, start + (i + CHUNK) / 48000 - time.perf_counter()))

        feeder = asyncio.create_task(feed())
        try:
            while True:
                ev = json.loads(await asyncio.wait_for(ws.recv(), 20))
                kind = ev["type"]
                now = time.perf_counter()
                kinds[kind] = kinds.get(kind, 0) + 1
                if kind == "input_audio_buffer.speech_stopped":
                    t.setdefault("stopped", now)
                elif kind == "conversation.item.input_audio_transcription.completed":
                    heard = ev.get("transcript", "")
                elif kind.endswith("audio.delta") and "transcript" not in kind:
                    t.setdefault("first_audio", now)
                elif kind in ("response.audio_transcript.delta", "response.output_audio_transcript.delta"):
                    said += ev.get("delta", "")
                elif kind == "response.done" and "end" in t:
                    t["done"] = now
                    break
                elif kind == "error":
                    return {"model": model, "error": ev["error"].get("message", ev)}
        finally:
            feeder.cancel()
    end = t.get("end", 0.0)
    ms = lambda k: round((t[k] - end) * 1000) if k in t and end else None  # noqa: E731
    return {
        "model": model,
        "eou_ms": ms("stopped"),
        "first_audio_ms": ms("first_audio"),
        "done_ms": ms("done"),
        "heard": heard.strip(),
        "said": said.strip(),
        "audio_events": sorted(k for k in kinds if "audio" in k and "transcri" not in k),
    }


async def main() -> None:
    question = Path(QUESTION).read_bytes()
    bearer = await token()
    for model in MODELS:
        try:
            r = await run(model, question, bearer)
        except Exception as exc:  # noqa: BLE001
            r = {"model": model, "error": f"{type(exc).__name__}: {exc}"}
        print(json.dumps(r, ensure_ascii=False))


asyncio.run(main())
