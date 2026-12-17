"""PROTOTYPE engine: Jarvis is only the voice of a chat.

Voice Live listens (noise suppression, semantic end of turn, transcription)
but never answers. Each thing the user says starts an ordinary turn of the
chat, with the chat's own model, tools and approvals; its text is read out
sentence by sentence as the model writes it (``tts``). The rest of the relay
(echo guard, voice commands, pause) is the realtime engine's.

The turn is ``plugin_api.ask_assistant`` with ``on_text`` (its text as it
streams) and ``servers`` (the tool servers a spoken request may use), #645.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import inspect
import json
import logging
import time
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

import httpx

from precursor import plugin_api
from precursor.plugin_api import (
    ConversationRef,
    PluginConversationError,
    SpeechServiceAuth,
    ask_assistant,
)
from precursor_jarvis import approvals, canvas_reading, compat, prefetch
from precursor_jarvis.config import PLUGIN_ID
from precursor_jarvis.kinds import DELEGATED, HEARD
from precursor_jarvis.relay import GREET, LISTENING, PLAYBACK, SAY, Browser, Relay, Upstream
from precursor_jarvis.tools import ANSWERED_ALOUD
from precursor_jarvis.tts import Sentences, synthesize

logger = logging.getLogger(__name__)

#: What the model is told about this turn (not stored: the chat keeps the user's words).
VOICE_HINT = (
    "\n\n(Message dicté à la voix ; ta réponse sera lue à voix haute. Réponds "
    "brièvement, en deux à quatre phrases simples, sans tableau ni liste longue : "
    "pour plusieurs éléments, dis combien il y en a et cite les deux ou trois plus "
    "importants. Un texte à lire, traduire ou résumer va en entier dans ta réponse : "
    "c'est lui qui sera lu. Un canvas seulement si on le demande, ou pour une page, "
    "un tableau ou un document long : alors aussi complet que la demande l'exige, "
    "et un canvas existant à compléter se modifie plutôt que de se refaire.)"
)


@dataclass
class _Clock:
    """When each step of one answer happened (time.perf_counter), for the latency log."""

    spoken: float | None = None
    heard: float | None = None
    started: float = field(default_factory=time.perf_counter)
    first_text: float | None = None
    first_sentence: float | None = None
    first_audio: float | None = None

    def report(self) -> str:
        base = self.spoken or self.heard or self.started

        def at(t: float | None) -> str:
            return f"{t - base:.2f}s" if t is not None else "-"

        return (
            f"transcribed {at(self.heard)}, turn {at(self.started)}, first text {at(self.first_text)}, "
            f"first sentence {at(self.first_sentence)}, first audio {at(self.first_audio)}"
        )


#: How long a spoken request's turn may take, in seconds.
ANSWER_TIMEOUT = 150.0


def streams_turns() -> bool:
    """Whether this Precursor lets a plugin hear a delegated turn as it streams
    (``ask_assistant(on_text=)``, #645): the chat and hybrid engines need it."""
    return "on_text" in inspect.signature(ask_assistant).parameters


async def _refresh() -> None:
    await prefetch.BRIEFING.load()


#: How long an answer waits for the user to finish a sentence, in 0.1 s steps.
USER_WAIT_STEPS = 50

#: Past this much spoken text, the rest of an answer stays on screen only.
SPOKEN_BUDGET = 700
_ENOUGH = "Je m'arrête là, la suite est dans la conversation."

Done = Callable[[str], Awaitable[None]]


class Speaker:
    """Runs the chat's turns and reads them out, one answer at a time."""

    def __init__(
        self,
        relay: Relay,
        auth: SpeechServiceAuth,
        voice: str,
        language: str,
        servers: frozenset[str] | None = None,
    ):
        self.relay = relay
        self.servers = servers
        self.auth = auth
        self.voice = voice
        self.language = language
        self.client = httpx.AsyncClient(timeout=30)
        self._turn: asyncio.Task[None] | None = None

    @property
    def busy(self) -> bool:
        return self._turn is not None and not self._turn.done()

    async def answer(
        self,
        text: str,
        clock: _Clock,
        *,
        kind: str = HEARD,
        call_id: str = "",
        on_done: Done | None = None,
    ) -> None:
        """A turn of the chat on ``text`` (stored under ``kind``), read out as it comes.

        ``call_id``: the tool call this answers (its card on the page runs until
        the answer is read). ``on_done`` gets the reply once read.
        """
        await self.interrupt()
        self._turn = asyncio.create_task(self._answer(text, clock, kind, call_id, on_done))

    async def resume(self, on_done: Done | None = None) -> None:
        """The rest of a turn parked on an approval the user just answered, read out."""
        await self.interrupt()
        self._turn = asyncio.create_task(
            self._answer("", _Clock(), HEARD, "", on_done, resume=True)
        )

    async def interrupt(self) -> None:
        """Stop reading out, and the chat's turn if it still runs."""
        task, self._turn = self._turn, None
        if task is None or task.done():
            return
        task.cancel()  # cancels the chat's turn too (ask_assistant)
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await task
        await self.relay.tell({"type": "jarvis.hush"})

    async def close(self) -> None:
        await self.interrupt()
        await self.client.aclose()

    async def _answer(
        self,
        text: str,
        clock: _Clock,
        kind: str,
        call_id: str,
        on_done: Done | None,
        *,
        resume: bool = False,
    ) -> None:
        clock.started = time.perf_counter()
        rid, item_id = f"cv-{uuid.uuid4().hex[:12]}", f"cv-item-{uuid.uuid4().hex[:12]}"
        tell = self.relay.tell
        await tell({"type": "response.created", "response": {"id": rid}})
        sentences: asyncio.Queue[str | None] = asyncio.Queue()
        cut = Sentences()

        async def on_text(delta: str) -> None:
            clock.first_text = clock.first_text or time.perf_counter()
            await tell(
                {"type": "response.audio_transcript.delta", "item_id": item_id, "delta": delta}
            )
            for sentence in cut.feed(delta):
                clock.first_sentence = clock.first_sentence or time.perf_counter()
                sentences.put_nowait(sentence)

        speaking = asyncio.create_task(self._speak(sentences, rid, clock))
        reply = ""
        # Cancelled (cut off, replaced by a newer request, the session closing):
        # the page is still told the request is over, or its card would run forever.
        cancelled = False
        try:
            try:
                known = prefetch.context_block(prefetch.BRIEFING.text)
                if not prefetch.BRIEFING.fresh:
                    self.relay.tools.spawn(_refresh())
                prompt = f"{text}\n\n({known})" if known else text
                if resume:
                    result = await plugin_api.resume_assistant(
                        PLUGIN_ID,
                        compat.target(self.relay.chat),
                        **compat.model_kw(self.relay.model),
                        on_text=on_text,
                        timeout=ANSWER_TIMEOUT,
                        servers=self.servers,
                    )
                else:
                    result = await ask_assistant(
                        compat.target(self.relay.chat),
                        text,
                        **compat.model_kw(self.relay.model),
                        kind=kind,
                        model_prompt=prompt + VOICE_HINT,
                        on_text=on_text,
                        servers=self.servers,
                        timeout=ANSWER_TIMEOUT,
                    )
                reply = result.reply or ""
                if result.awaiting_approval:
                    for sentence in cut.flush():
                        sentences.put_nowait(sentence)
                    sentences.put_nowait(await self.relay.approval_waits())
            except (
                PluginConversationError,
                Exception,
            ) as exc:  # busy, stopped, timed out, a provider error
                logger.warning("Jarvis chat voice: the turn failed: %s", exc)
                sentences.put_nowait("Je n'ai pas pu répondre, désolé.")
            finally:
                for sentence in cut.flush():
                    sentences.put_nowait(sentence)
                sentences.put_nowait(None)
            await speaking
        except asyncio.CancelledError:
            cancelled = True
            speaking.cancel()
        finally:
            with contextlib.suppress(Exception):
                await tell(
                    {
                        "type": "response.audio_transcript.done",
                        "item_id": item_id,
                        "transcript": reply,
                    }
                )
                await tell({"type": "response.done", "response": {"id": rid, "output": []}})
                if call_id:
                    await tell(
                        {
                            "type": "jarvis.tool",
                            "name": "ask_precursor",
                            "call_id": call_id,
                            "status": "done",
                            "output": (reply or ("Interrompu." if cancelled else ""))[:4000],
                        }
                    )
                logger.info("Jarvis chat voice latency: %s", clock.report())
        if cancelled:
            raise asyncio.CancelledError
        if on_done is not None and reply:
            await on_done(reply)

    async def say_line(self, text: str) -> None:
        """Read one fixed line out (the greeting): no chat turn behind it."""
        rid, item_id = f"cv-{uuid.uuid4().hex[:12]}", f"cv-item-{uuid.uuid4().hex[:12]}"
        tell = self.relay.tell
        await tell({"type": "response.created", "response": {"id": rid}})
        sentences: asyncio.Queue[str | None] = asyncio.Queue()
        sentences.put_nowait(text)
        sentences.put_nowait(None)
        try:
            await self._speak(sentences, rid, _Clock())
        finally:
            await tell(
                {"type": "response.audio_transcript.done", "item_id": item_id, "transcript": text}
            )
            await tell({"type": "response.done", "response": {"id": rid, "output": []}})

    async def _speak(self, sentences: asyncio.Queue[str | None], rid: str, clock: _Clock) -> None:
        spoken = 0
        first = True
        while (sentence := await sentences.get()) is not None:
            if spoken >= SPOKEN_BUDGET:
                continue  # drained: the rest is on screen
            spoken += len(sentence)
            if spoken >= SPOKEN_BUDGET:
                sentence = f"{sentence} {_ENOUGH}"
            if first:
                # Don't start over the user mid-sentence (it would also clip
                # them: the page mutes the mic as Jarvis starts); wait a little.
                for _ in range(USER_WAIT_STEPS):
                    if not self.relay.user_speaking:
                        break
                    await asyncio.sleep(0.1)
                first = False
            self.relay.echo.heard(sentence + " ")
            try:
                async for chunk in synthesize(
                    self.client, self.auth, sentence, self.voice, self.language
                ):
                    clock.first_audio = clock.first_audio or time.perf_counter()
                    delta = base64.b64encode(chunk).decode()
                    await self.relay.tell(
                        {"type": "response.audio.delta", "response_id": rid, "delta": delta}
                    )
            except httpx.HTTPError as exc:
                logger.warning("Jarvis chat voice: synthesis failed: %s", exc)


class ChatVoiceRelay(Relay):
    """The realtime relay, with the chat's model answering instead of Voice Live's."""

    def __init__(
        self,
        browser: Browser,
        upstream: Upstream,
        chat: ConversationRef,
        turn_detection: dict[str, Any] | None,
        *,
        auth: SpeechServiceAuth,
        voice: str,
        language: str,
        servers: frozenset[str] | None = None,
    ) -> None:
        super().__init__(browser, upstream, chat, turn_detection)
        self.speaker = Speaker(self, auth, voice, language, servers)
        self._spoken_at: float | None = None

    async def run(self) -> None:
        try:
            await super().run()
        finally:
            await self.speaker.close()

    async def _up(self) -> None:
        while True:
            raw = await self.browser.receive_text()
            try:
                event = json.loads(raw)
            except json.JSONDecodeError:
                continue
            kind = event.get("type")
            if kind in ("input_audio_buffer.append", "input_audio_buffer.clear"):
                await self.upstream.send(raw)
            elif kind == "response.cancel":
                await self.speaker.interrupt()
            elif kind == SAY:
                await self.say(str(event.get("text") or ""))
            elif kind == PLAYBACK:
                self.echo.playback(bool(event.get("playing")))
            elif kind == LISTENING:
                await self._set_paused(not event.get("on"))
            elif kind == GREET:
                await self.greet()

    async def handle(self, event: dict[str, Any]) -> None:
        kind = event.get("type")
        if kind == "input_audio_buffer.speech_started":
            self.user_speaking = True
            self.echo.speech_started(str(event.get("item_id")), responding=self.speaker.busy)
            return
        if kind == "input_audio_buffer.speech_stopped":
            self._spoken_at = time.perf_counter()
        await super().handle(event)

    async def greet(self) -> None:
        """Woken by its name: the chat engine has no realtime model to ask, it says it."""
        if not self.paused and not self.speaker.busy:
            self.tools.spawn(self.speaker.say_line(self.greeting.strip() or "Oui ?"))

    async def _transcribed(self, item_id: str, transcript: str) -> None:
        self._awaiting.discard(item_id)
        command = self.command_in(transcript)
        if self.echo.is_echo(item_id, transcript, command=command is not None):
            await self._drop_turn(item_id, "echo")
        elif command is not None:
            await self._drop_turn(item_id, "command")
            if command == "stop":
                await self.speaker.interrupt()
            await self._command(command)
        elif self.paused:
            await self._drop_turn(item_id, "paused")
        elif transcript.strip():
            clock = _Clock(spoken=self._spoken_at, heard=time.perf_counter())
            await self.speaker.answer(transcript.strip(), clock)
        # Voice Live keeps no history here: the chat is the conversation.
        await self._delete([item_id])

    async def say(self, text: str) -> None:
        """Typed text, a suggestion or a canvas's ask: a turn of the chat, read out."""
        if text.strip():
            await self.speaker.answer(text.strip(), _Clock())


class HybridRelay(Relay):
    """Voice Live's realtime model up front, Precursor's chat behind it.

    The realtime model answers what it can at once (small talk, what its
    instructions already hold, like the agenda read ahead) and says what it is
    about to do. A request needing the user's data or tools (``ask_precursor``)
    becomes a turn of the session chat, its model and tools, read out by
    Jarvis as it is written, in the same voice; the realtime model is then told
    what was answered, for what comes next.
    """

    def __init__(
        self,
        browser: Browser,
        upstream: Upstream,
        chat: ConversationRef,
        turn_detection: dict[str, Any] | None,
        *,
        auth: SpeechServiceAuth,
        voice: str,
        language: str,
        servers: frozenset[str] | None = None,
    ) -> None:
        super().__init__(browser, upstream, chat, turn_detection)
        self.speaker = Speaker(self, auth, voice, language, servers)
        self.tools.delegate = self._delegate

    async def run(self) -> None:
        try:
            await super().run()
        finally:
            await self.speaker.close()

    async def _delegate(self, request: str, call_id: str) -> None:
        # The realtime model rewrites what it hands over, and may mishear a code or
        # a name doing it: the user's own words go along, and win.
        said = self.last_heard.strip()
        if said and said not in request:
            request = f"{request}\n\n(Mots exacts de l'utilisateur, qui font foi en cas d'écart : « {said} »)"
        await self.speaker.answer(
            request, _Clock(), kind=DELEGATED, call_id=call_id, on_done=self._answered
        )

    async def _answered(self, reply: str) -> None:
        """Tell the realtime model what Precursor said aloud, without asking it to speak.

        With the words of the canvases it showed: asked later to read one, the
        realtime model reads them instead of making a text up.
        """
        said = canvas_reading.without_fences(reply)[:3000]
        words = await canvas_reading.canvas_words(reply, 4000)
        await self.note(
            f"Precursor a répondu, et c'est déjà lu à voix haute à l'utilisateur : {said}"
            + (f"\n\n{words}" if words else "")
        )

    async def _up(self) -> None:
        # The page's "cut Jarvis off" also stops a delegation being read out.
        while True:
            raw = await self.browser.receive_text()
            try:
                event = json.loads(raw)
            except json.JSONDecodeError:
                continue
            kind = event.get("type")
            if kind == "response.cancel":
                await self.speaker.interrupt()
            if kind in ("input_audio_buffer.append", "input_audio_buffer.clear", "response.cancel"):
                await self.upstream.send(raw)
            elif kind == SAY:
                await self.say(str(event.get("text") or ""))
            elif kind == PLAYBACK:
                self.echo.playback(bool(event.get("playing")))
            elif kind == LISTENING:
                await self._set_paused(not event.get("on"))
            elif kind == GREET:
                await self.greet()
            elif kind == approvals.APPROVE:
                self.tools.spawn(self.approved_from_page(event))

    async def approve(self, approve: bool, note: str | None = None) -> tuple[str, bool]:
        """Answer what waits, then read the rest of the turn out as it is written."""
        refused = await self._decide(approve, note)
        if refused:
            return refused, False
        await self.speaker.resume(on_done=self._answered)
        return ANSWERED_ALOUD, True

    async def _transcribed(self, item_id: str, transcript: str) -> None:
        await super()._transcribed(item_id, transcript)
        # The user spoke over a delegation being read (not its echo): stop it.
        if (self.speaker.busy and item_id not in self._echoes) or self.command_in(
            transcript
        ) == "stop":
            await self.speaker.interrupt()
