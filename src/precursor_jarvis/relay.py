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

from precursor import plugin_api
from precursor.plugin_api import (
    ConversationRef,
    PluginConversationError,
    SessionLocal,
)
from precursor_jarvis import approvals, compat, followups
from precursor_jarvis.commands import Command, detect
from precursor_jarvis.config import API_VERSION, PLUGIN_ID
from precursor_jarvis.echo import EchoGuard
from precursor_jarvis.kinds import HEARD, VOICE
from precursor_jarvis.tools import DISPLAY_ONLY, ToolContext, run_tool

logger = logging.getLogger(__name__)

#: What the page may send upstream as is; anything else (a `session.update`
#: that would swap the instructions or tools, say) is dropped.
BROWSER_EVENTS = frozenset(
    {"input_audio_buffer.append", "input_audio_buffer.clear", "response.cancel"}
)
#: The page's own event: text the user picked (a suggestion, a canvas's ask).
SAY = "jarvis.say"
#: The page's own event: whether Jarvis's audio is playing (for the echo guard).
PLAYBACK = "jarvis.playback"
#: The page's own event: pause or resume listening (the orb, a shortcut).
LISTENING = "jarvis.listening"
#: The page's own event: woken by its name, the assistant says a word or two.
GREET = "jarvis.greet"
#: What the realtime model is asked to say then (this response only).
GREETING = (
    "L'utilisateur vient de t'appeler par ton nom. Réponds seulement par deux ou "
    "trois mots dans sa langue, comme « Oui ? » ou « Je t'écoute. », puis attends."
)


def greeting_instructions(greeting: str) -> str:
    """The greeting's instructions: the user's own line word for word, else a word or two."""
    if not greeting.strip():
        return GREETING
    return f"L'utilisateur vient de t'appeler par ton nom. Dis exactement, et rien d'autre : « {greeting.strip()} »"


#: To the page: the session got its name (``public_id``, ``title``).
NAMED = "jarvis.named"
#: The user's turns after which the session is named from what was said.
NAME_AFTER = 3
_MAX_SAY = 2000
#: How much of a tool's result the page shows in its card.
_SHOWN_OUTPUT = 4000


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
    def __init__(
        self,
        browser: Browser,
        upstream: Upstream,
        chat: ConversationRef,
        turn_detection: dict[str, Any] | None = None,
    ) -> None:
        self.browser = browser
        self.turn_detection = turn_detection
        # Paused: Jarvis neither answers nor keeps anything it may still hear,
        # until the page wakes it: it turns the microphone off meanwhile.
        self.paused = False
        #: The assistant's name: said around a command ("Keops, stop"), it is ignored.
        self.name = ""
        #: What it says when the wake word wakes it (a setting); empty: its own words.
        self.greeting = ""
        self.upstream = upstream
        self.chat = chat
        self.tools = ToolContext(chat=chat, tell=self._tell)
        self.tools.approve = self.approve
        self.tools.approvals = self.approvals_for_model
        # Arguments as streamed, by call id: the authoritative copy.
        self._arguments: dict[str, str] = {}
        # The user's transcription lands after Jarvis has started answering:
        # user items committed but not transcribed yet, and the replies held
        # back until they are, so the chat keeps question before answer.
        self._awaiting: set[str] = set()
        self._held: list[tuple[str | None, str]] = []
        # Which user turn each response answers, and the items it produced:
        # what goes when that turn turns out to be Jarvis's own echo.
        self.echo = EchoGuard()
        self._echoes: set[str] = set()
        self._last_turn: str | None = None
        self._trigger: dict[str, str] = {}
        self._items_of: dict[str, list[str]] = {}
        self._active: str | None = None
        #: The user is talking right now (between speech start and stop).
        self.user_speaking = False
        #: What the user said last, as transcribed (handed along with a delegation).
        self.last_heard = ""
        #: The user's lines stored so far (the session is named after NAME_AFTER).
        self._said = 0
        #: The model of the session's delegated turns (one turn at a time, #657).
        self.model: dict[str, object] | None = None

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
            try:
                event = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if event.get("type") in BROWSER_EVENTS:
                await self.upstream.send(raw)
            elif event.get("type") == SAY:
                await self.say(str(event.get("text") or ""))
            elif event.get("type") == PLAYBACK:
                self.echo.playback(bool(event.get("playing")))
            elif event.get("type") == LISTENING:
                await self._set_paused(not event.get("on"))
            elif event.get("type") == GREET:
                await self.greet()
            elif event.get("type") == approvals.APPROVE:
                self.tools.spawn(self.approved_from_page(event))

    # --- Approvals (#653): a delegated turn stopped on one, the user answers it.

    async def show_approvals(self) -> list[Any]:
        """The requests waiting in the session chat, shown in the page's voice dock."""
        items = await approvals.waiting(self.chat)
        await self._tell({"type": approvals.APPROVALS, "items": approvals.for_page(items)})
        return items

    async def approvals_for_model(self) -> str:
        """For a delegation that stopped on an approval: what the realtime model says and does."""
        items = await self.show_approvals()
        if not items:
            return "Une action attend l'approbation de l'utilisateur dans la conversation."
        return f"{approvals.for_model(items)} Lis-lui d'abord ceci : « {approvals.spoken(items)} »"

    async def approval_waits(self) -> str:
        """For a delegation read out (hybrid): what to say, with the realtime model told."""
        items = await self.show_approvals()
        if not items:
            return "Une action attend ton approbation dans la conversation."
        await self.note(approvals.for_model(items))
        return approvals.spoken(items)

    async def approve(self, approve: bool, note: str | None = None) -> tuple[str, bool]:
        """Answer what waits, then resume the turn; what to tell the model, and whether
        the work answers aloud on its own (it doesn't here: the reply is returned)."""
        refused = await self._decide(approve, note)
        if refused:
            return refused, False
        try:
            answer = await plugin_api.resume_assistant(
                PLUGIN_ID, compat.target(self.chat), timeout=150, **compat.model_kw(self.model)
            )
        except PluginConversationError as exc:
            return f"La suite se poursuit dans la conversation ({exc}).", False
        if answer.awaiting_approval:
            return f"{answer.reply}\n{await self.approvals_for_model()}", False
        return answer.reply or ("C'est fait." if approve else "C'est annulé."), False

    async def _decide(self, approve: bool, note: str | None) -> str | None:
        """Record the answer; why it couldn't be, if so."""
        if not approvals.supported():
            return "Cette version de Precursor ne permet pas de répondre d'ici : il faut valider dans la conversation."
        try:
            await approvals.decide_all(self.chat, approve, note)
        except Exception as exc:  # already decided, the chat gone
            return f"La réponse n'a pas pu être enregistrée : {exc}"
        await self._tell({"type": approvals.APPROVALS, "items": []})
        return None

    async def approved_from_page(self, event: dict[str, Any]) -> None:
        """The dock's buttons: as if the user had said it; the model then says the rest."""
        text, quiet = await self.approve(
            bool(event.get("approve")), str(event.get("note") or "") or None
        )
        if not quiet:
            await self.note(f"Precursor a repris après la réponse de l'utilisateur : {text[:3000]}")
            await self.upstream.send(json.dumps({"type": "response.create"}))

    async def greet(self) -> None:
        """Woken by its name: a word or two, so the user hears it is listening."""
        if self.paused or self._active:
            return
        response = {"instructions": greeting_instructions(self.greeting)}
        await self.upstream.send(json.dumps({"type": "response.create", "response": response}))

    async def note(self, text: str) -> None:
        """A system note in the realtime model's conversation (it isn't asked to speak)."""
        item = {
            "type": "message",
            "role": "system",
            "content": [{"type": "input_text", "text": text}],
        }
        await self.upstream.send(json.dumps({"type": "conversation.item.create", "item": item}))

    async def say(self, text: str) -> None:
        """Put the user's picked text in the conversation, as if they had said it."""
        text = text.strip()[:_MAX_SAY]
        if not text:
            return
        if self._active:
            await self.upstream.send(json.dumps({"type": "response.cancel"}))
        await self.upstream.send(
            json.dumps(
                {
                    "type": "conversation.item.create",
                    "item": {
                        "type": "message",
                        "role": "user",
                        "content": [{"type": "input_text", "text": text}],
                    },
                }
            )
        )
        await self.upstream.send(json.dumps({"type": "response.create"}))
        await self._store("user", text)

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
        if kind == "response.created":
            await self._response_created(event.get("response") or {})
        elif kind == "response.output_item.added":
            rid, item = str(event.get("response_id")), event.get("item") or {}
            self._items_of.setdefault(rid, []).append(str(item.get("id")))
        elif kind == "response.audio_transcript.delta":
            self.echo.heard(str(event.get("delta") or ""))
        elif kind == "input_audio_buffer.speech_started":
            self.user_speaking = True
            self.echo.speech_started(str(event.get("item_id")), responding=self._active is not None)
        elif kind == "input_audio_buffer.speech_stopped":
            self.user_speaking = False
        elif kind == "input_audio_buffer.committed":
            await self._committed(str(event.get("item_id")))
        elif kind == "conversation.item.input_audio_transcription.completed":
            await self._transcribed(str(event.get("item_id")), str(event.get("transcript") or ""))
        elif kind == "conversation.item.input_audio_transcription.failed":
            self._awaiting.discard(str(event.get("item_id")))
            await self._flush()
        elif kind == "response.function_call_arguments.done":
            self._arguments[str(event.get("call_id"))] = str(event.get("arguments") or "")
        elif kind == "response.done":
            await self._response_done(event.get("response") or {})
        elif kind == "error":
            logger.warning("Voice Live error: %s", event.get("error"))

    async def _committed(self, item_id: str) -> None:
        self._awaiting.add(item_id)
        if self._active is not None and self._active not in self._trigger:
            # The service may announce the answer a moment before the turn it answers.
            await self._link(self._active, item_id)
        else:
            self._last_turn = item_id

    async def _response_created(self, response: dict[str, Any]) -> None:
        rid = str(response.get("id"))
        self._active = rid
        if self._last_turn:
            item_id, self._last_turn = self._last_turn, None
            await self._link(rid, item_id)

    async def _link(self, rid: str, item_id: str) -> None:
        """`rid` answers `item_id`: cancel it if that turn was not for the model."""
        self._trigger[rid] = item_id
        if item_id in self._echoes:
            await self._drop_turn(item_id, "dropped")
        elif self.paused:
            await self._drop_turn(item_id, "paused")

    def command_in(self, transcript: str) -> Command | None:
        """The spoken command `transcript` is, with the assistant's name around it ignored."""
        return detect(transcript, self.name)

    async def _transcribed(self, item_id: str, transcript: str) -> None:
        self._awaiting.discard(item_id)
        command = self.command_in(transcript)
        echo = self.echo.is_echo(item_id, transcript, command=command is not None)
        logger.info("Jarvis heard %r: %s", transcript[:80], self.echo.last_reason)
        if echo:
            await self._drop_turn(item_id, "echo")
        elif command is not None:
            await self._drop_turn(item_id, "command")
            await self._command(command)
        elif self.paused:
            await self._drop_turn(item_id, "paused")
        else:
            self.last_heard = transcript
            await self._store("user", transcript)
        await self._flush()

    async def _command(self, command: Command) -> None:
        logger.info("Jarvis voice command: %s", command)
        if command in ("pause", "resume"):
            await self._set_paused(command == "pause")
        # The page acts on the rest: hush, end or restart the session.
        await self._tell({"type": "jarvis.command", "name": command})

    async def _set_paused(self, paused: bool) -> None:
        if paused == self.paused:
            return
        self.paused = paused
        if self.turn_detection is not None:
            # No answer on its own while paused; the guard in _response_created
            # covers a service that ignores the setting.
            detection = {**self.turn_detection, "create_response": not paused}
            await self.upstream.send(
                json.dumps({"type": "session.update", "session": {"turn_detection": detection}})
            )
        await self._tell({"type": "jarvis.paused", "paused": paused})

    async def _drop_turn(self, item_id: str, reason: str) -> None:
        """Forget a turn that was not for the model (Jarvis's own echo, a
        command, talk while paused), and the reply it got."""
        first = item_id not in self._echoes
        self._echoes.add(item_id)
        self._held = [(t, text) for t, text in self._held if t != item_id]
        rid = next((r for r, t in self._trigger.items() if t == item_id), None)
        cancelled = rid is not None and rid == self._active
        if cancelled:
            await self.upstream.send(json.dumps({"type": "response.cancel"}))
        elif not first:
            return
        if first:
            if reason == "echo":
                logger.info("Jarvis heard itself; dropping turn %s", item_id)
            await self._delete([item_id])
        await self._tell(
            {
                "type": "jarvis.echo",
                "reason": reason,
                "item_id": item_id,
                "cancelled": cancelled,
                "items": list(self._items_of.get(rid or "", [])),
            }
        )

    async def _delete(self, item_ids: list[str]) -> None:
        for item_id in item_ids:
            await self.upstream.send(
                json.dumps({"type": "conversation.item.delete", "item_id": item_id})
            )

    async def _response_done(self, response: dict[str, Any]) -> None:
        rid = str(response.get("id"))
        if self._active == rid:
            self._active = None
        trigger = self._trigger.pop(rid, None)
        self._items_of.pop(rid, None)
        output = response.get("output") or []
        if trigger in self._echoes:
            await self._delete([str(item.get("id")) for item in output if item.get("id")])
            return
        said = ""
        called: list[tuple[str, bool]] = []
        for item in output:
            if item.get("type") == "message":
                text = _assistant_text(item)
                said = text or said
                await self._reply(text, trigger)
            elif item.get("type") == "function_call":
                called.append(await self._call(item))
        # A tool's result needs an answer, unless the model already spoke and
        # the tools only changed what the page shows (a visual, suggestions), or
        # the work answers aloud on its own (a delegation, hybrid engine).
        if called and not all(quiet or (said and name in DISPLAY_ONLY) for name, quiet in called):
            await self.upstream.send(json.dumps({"type": "response.create"}))
        elif not called and followups.asks(said):
            self.tools.spawn(followups.propose(said, self._tell))

    async def _call(self, item: dict[str, Any]) -> tuple[str, bool]:
        """Run one tool call; its name, and whether its work answers on its own."""
        name = str(item.get("name") or "")
        call_id = str(item.get("call_id"))
        self.tools.call_id = call_id
        quiet = False
        await self._tell(
            {"type": "jarvis.tool", "name": name, "call_id": call_id, "status": "running"}
        )
        try:
            arguments = self._arguments.pop(str(item.get("call_id")), None)
            result = await run_tool(name, arguments or str(item.get("arguments") or ""), self.tools)
        except asyncio.CancelledError:
            # The session is closing: still close the tool's card on the page.
            with contextlib.suppress(Exception):
                await self._tell(
                    {
                        "type": "jarvis.tool",
                        "name": name,
                        "call_id": call_id,
                        "status": "done",
                        "output": "Interrompu.",
                    }
                )
            raise
        except Exception:  # a broken tool must not end the conversation
            logger.exception("Jarvis tool %s failed", name)
            output, opened = "L'outil a échoué.", None
        else:
            output, opened, quiet = result.output, result.opened, result.quiet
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
        if not quiet:  # a quiet call's work tells the page when it is done
            await self._tell(
                {
                    "type": "jarvis.tool",
                    "name": name,
                    "call_id": call_id,
                    "status": "done",
                    "opened": asdict(opened) if opened else None,
                    "output": output[:_SHOWN_OUTPUT],
                }
            )
        return name, quiet

    async def _reply(self, text: str, trigger: str | None = None) -> None:
        if self._awaiting:
            self._held.append((trigger, text))
        else:
            await self._store("assistant", text)

    async def _flush(self) -> None:
        if self._awaiting:
            return
        held, self._held = self._held, []
        for _trigger, text in held:
            await self._store("assistant", text)

    async def _store(self, role: Literal["user", "assistant"], text: str) -> None:
        if not text.strip():
            return
        async with SessionLocal() as session:
            await compat.store_line(
                session, self.chat, role, text, kind=VOICE if role == "assistant" else HEARD
            )
        if role == "user":
            self._said += 1
            if self._said == NAME_AFTER:
                self.tools.spawn(self._name())

    async def _name(self) -> None:
        """A few turns in, the session (and its chat) get a name from what was said."""
        from precursor_jarvis import sessions  # deferred: sessions pulls in the app's chats

        title = await sessions.name_session(self.chat)
        if title:
            await self._tell({"type": NAMED, "public_id": self.chat.public_id, "title": title})

    async def tell(self, event: dict[str, Any]) -> None:
        """Send ``event`` to the page (for helpers working for this relay)."""
        await self._tell(event)

    async def _tell(self, event: dict[str, Any]) -> None:
        with contextlib.suppress(Exception):
            await self.browser.send_text(json.dumps(event))
