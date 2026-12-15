"""Relay between the page and an Azure Voice Live session.

The page streams microphone PCM16 and plays the audio deltas back; everything
else happens here, so the browser never holds a credential and never runs a
tool: the session's configuration, persisting each finished line to the Jarvis
chat, and answering the model's function calls.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
from dataclasses import asdict
from typing import Any, Literal, Protocol
from urllib.parse import urlencode

from precursor.plugin_api import SessionLocal, append_chat_message
from precursor_jarvis.config import API_VERSION
from precursor_jarvis.tools import run_tool

logger = logging.getLogger(__name__)

#: What the page may send upstream; anything else (a `session.update` that
#: would swap the instructions or tools, say) is dropped.
BROWSER_EVENTS = frozenset(
    {"input_audio_buffer.append", "input_audio_buffer.clear", "response.cancel"}
)


class Upstream(Protocol):
    async def send(self, message: str) -> None: ...
    def __aiter__(self) -> Any: ...


class Browser(Protocol):
    async def send_text(self, data: str) -> None: ...
    async def receive_text(self) -> str: ...


def voice_live_url(host: str, model: str) -> str:
    query = urlencode({"api-version": API_VERSION, "model": model})
    return f"wss://{host}/voice-live/realtime?{query}"


def _assistant_text(item: dict[str, Any]) -> str:
    parts = item.get("content") or []
    return " ".join(
        str(p.get("transcript") or p.get("text") or "") for p in parts if isinstance(p, dict)
    ).strip()


class Relay:
    def __init__(self, browser: Browser, upstream: Upstream, chat_id: int) -> None:
        self.browser = browser
        self.upstream = upstream
        self.chat_id = chat_id
        # Arguments as streamed, by call id: the authoritative copy.
        self._arguments: dict[str, str] = {}
        # The user's transcription lands after Jarvis has started answering:
        # user items committed but not transcribed yet, and the replies held
        # back until they are, so the chat keeps question before answer.
        self._awaiting: set[str] = set()
        self._held: list[str] = []

    async def run(self) -> None:
        tasks = [asyncio.create_task(self._down()), asyncio.create_task(self._up())]
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in tasks:
                task.cancel()
            for task in tasks:
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await task
            self._awaiting.clear()
            await self._flush()

    async def _up(self) -> None:
        while True:
            raw = await self.browser.receive_text()
            with contextlib.suppress(json.JSONDecodeError):
                if json.loads(raw).get("type") in BROWSER_EVENTS:
                    await self.upstream.send(raw)

    async def _down(self) -> None:
        async for message in self.upstream:
            raw = message if isinstance(message, str) else message.decode()
            await self.browser.send_text(raw)
            try:
                event = json.loads(raw)
            except json.JSONDecodeError:
                continue
            await self.handle(event)

    async def handle(self, event: dict[str, Any]) -> None:
        kind = event.get("type")
        if kind == "input_audio_buffer.committed":
            self._awaiting.add(str(event.get("item_id")))
        elif kind == "conversation.item.input_audio_transcription.completed":
            self._awaiting.discard(str(event.get("item_id")))
            await self._store("user", str(event.get("transcript") or ""))
            await self._flush()
        elif kind == "conversation.item.input_audio_transcription.failed":
            self._awaiting.discard(str(event.get("item_id")))
            await self._flush()
        elif kind == "response.function_call_arguments.done":
            self._arguments[str(event.get("call_id"))] = str(event.get("arguments") or "")
        elif kind == "response.done":
            await self._response_done(event.get("response") or {})
        elif kind == "error":
            logger.warning("Voice Live error: %s", event.get("error"))

    async def _response_done(self, response: dict[str, Any]) -> None:
        called = False
        for item in response.get("output") or []:
            if item.get("type") == "message":
                await self._reply(_assistant_text(item))
            elif item.get("type") == "function_call":
                await self._call(item)
                called = True
        if called:
            await self.upstream.send(json.dumps({"type": "response.create"}))

    async def _call(self, item: dict[str, Any]) -> None:
        name = str(item.get("name") or "")
        await self._tell({"type": "jarvis.tool", "name": name, "status": "running"})
        try:
            arguments = self._arguments.pop(str(item.get("call_id")), None)
            result = await run_tool(name, arguments or str(item.get("arguments") or ""))
        except Exception:  # a broken tool must not end the conversation
            logger.exception("Jarvis tool %s failed", name)
            output, opened = "L'outil a échoué.", None
        else:
            output, opened = result.output, result.opened
        await self.upstream.send(
            json.dumps(
                {
                    "type": "conversation.item.create",
                    "item": {
                        "type": "function_call_output",
                        "call_id": item.get("call_id"),
                        "output": output,
                    },
                }
            )
        )
        await self._tell(
            {
                "type": "jarvis.tool",
                "name": name,
                "status": "done",
                "opened": asdict(opened) if opened else None,
                "output": output[:300],
            }
        )

    async def _reply(self, text: str) -> None:
        if self._awaiting:
            self._held.append(text)
        else:
            await self._store("assistant", text)

    async def _flush(self) -> None:
        if self._awaiting:
            return
        held, self._held = self._held, []
        for text in held:
            await self._store("assistant", text)

    async def _store(self, role: Literal["user", "assistant"], text: str) -> None:
        if not text.strip():
            return
        async with SessionLocal() as session:
            await append_chat_message(session, self.chat_id, role, text)

    async def _tell(self, event: dict[str, Any]) -> None:
        with contextlib.suppress(Exception):
            await self.browser.send_text(json.dumps(event))
