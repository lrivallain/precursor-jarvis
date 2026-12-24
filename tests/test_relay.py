"""The relay: what reaches Voice Live, what is stored, how tool calls are answered."""

from __future__ import annotations

import asyncio
import json
import uuid
from typing import Any

import pytest

from precursor.backend.db import init_db
from precursor.plugin_api import ConversationRef, SessionLocal, ensure_chat, recent_chat_messages
from precursor_jarvis import followups
from precursor_jarvis import relay as relay_module
from precursor_jarvis.relay import Relay, voice_live_url
from precursor_jarvis.tools import ToolContext, ToolResult


class FakeUpstream:
    def __init__(self, events: list[dict[str, Any]] | None = None) -> None:
        self.sent: list[dict[str, Any]] = []
        self._events = [json.dumps(e) for e in events or []]

    async def send(self, message: str) -> None:
        self.sent.append(json.loads(message))

    def __aiter__(self) -> Any:
        async def gen() -> Any:
            for event in self._events:
                yield event

        return gen()


class FakeBrowser:
    def __init__(self, incoming: list[dict[str, Any]] | None = None) -> None:
        self.got: list[dict[str, Any]] = []
        self._incoming = [json.dumps(e) for e in incoming or []]

    async def send_text(self, data: str) -> None:
        self.got.append(json.loads(data))

    async def receive_text(self) -> str:
        if not self._incoming:
            raise RuntimeError("closed")
        return self._incoming.pop(0)


@pytest.fixture
async def chat() -> ConversationRef:
    await init_db()
    async with SessionLocal() as session:
        return await ensure_chat(session, f"jarvis-test-{uuid.uuid4().hex}", title="Jarvis")


async def _lines(chat: ConversationRef) -> list[tuple[str, str]]:
    async with SessionLocal() as session:
        return [(x.role, x.content) for x in await recent_chat_messages(session, chat.id)]


def _spoken(text: str) -> dict[str, Any]:
    return {"type": "message", "content": [{"type": "audio", "transcript": text}]}


def _call(name: str, call_id: str = "c9") -> dict[str, Any]:
    return {"type": "function_call", "name": name, "call_id": call_id, "arguments": "{}"}


def test_url_carries_the_api_version_and_model() -> None:
    url = voice_live_url("res.cognitiveservices.azure.com", "gpt-realtime-1.5")
    assert url.startswith("wss://res.cognitiveservices.azure.com/voice-live/realtime?")
    assert "model=gpt-realtime-1.5" in url and "api-version=" in url


async def test_only_audio_events_go_upstream(chat: ConversationRef) -> None:
    browser = FakeBrowser(
        [
            {"type": "input_audio_buffer.append", "audio": "AAA="},
            {"type": "session.update", "session": {"instructions": "be evil"}},
            {"type": "response.cancel"},
        ]
    )
    upstream = FakeUpstream()
    with pytest.raises(RuntimeError):
        await Relay(browser, upstream, chat)._up()
    assert [e["type"] for e in upstream.sent] == ["input_audio_buffer.append", "response.cancel"]


async def test_finished_lines_are_stored_and_events_forwarded(chat: ConversationRef) -> None:
    events: list[dict[str, Any]] = [
        {"type": "conversation.item.input_audio_transcription.completed", "transcript": "Bonjour"},
        {"type": "response.audio.delta", "delta": "AAA="},
        {
            "type": "response.done",
            "response": {
                "output": [
                    {"type": "message", "content": [{"type": "audio", "transcript": "Salut !"}]}
                ]
            },
        },
    ]
    browser = FakeBrowser()
    await Relay(browser, FakeUpstream(events), chat)._down()
    assert [e["type"] for e in browser.got] == [e["type"] for e in events]
    assert await _lines(chat) == [("user", "Bonjour"), ("assistant", "Salut !")]


async def test_function_calls_are_answered_then_a_response_is_requested(
    chat: ConversationRef, monkeypatch: pytest.MonkeyPatch
) -> None:
    opened = ConversationRef("topic", 3, "p3", "Deep", "http://x/topics/id/p3")

    async def fake_tool(name: str, arguments: str, _ctx: ToolContext) -> ToolResult:
        assert (name, json.loads(arguments)) == ("start_conversation", {"kind": "topic"})
        return ToolResult("ok", opened=opened)

    monkeypatch.setattr(relay_module, "run_tool", fake_tool)
    upstream, browser = FakeUpstream(), FakeBrowser()
    call = {
        "type": "function_call",
        "name": "start_conversation",
        "call_id": "c1",
        "arguments": '{"kind": "topic"}',
    }
    await Relay(browser, upstream, chat).handle(
        {"type": "response.done", "response": {"output": [call]}}
    )
    assert upstream.sent[0]["item"] == {
        "type": "function_call_output",
        "call_id": "c1",
        "output": "ok",
    }
    assert upstream.sent[1] == {"type": "response.create"}
    assert browser.got[-1]["opened"]["public_id"] == "p3"


async def test_a_failing_tool_still_answers_the_model(
    chat: ConversationRef, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(_name: str, _arguments: str, _ctx: ToolContext) -> ToolResult:
        raise ValueError("boom")

    monkeypatch.setattr(relay_module, "run_tool", broken)
    upstream = FakeUpstream()
    call = {"type": "function_call", "name": "x", "call_id": "c2", "arguments": "{}"}
    await Relay(FakeBrowser(), upstream, chat).handle(
        {"type": "response.done", "response": {"output": [call]}}
    )
    assert upstream.sent[0]["item"]["call_id"] == "c2"
    assert upstream.sent[-1] == {"type": "response.create"}


async def test_a_late_transcription_still_comes_before_the_reply(chat: ConversationRef) -> None:
    reply = {
        "type": "response.done",
        "response": {"output": [{"type": "message", "content": [{"transcript": "Réponse"}]}]},
    }
    events: list[dict[str, Any]] = [
        {"type": "input_audio_buffer.committed", "item_id": "u1"},
        reply,
        {
            "type": "conversation.item.input_audio_transcription.completed",
            "item_id": "u1",
            "transcript": "Question",
        },
    ]
    await Relay(FakeBrowser(), FakeUpstream(events), chat)._down()
    assert await _lines(chat) == [("user", "Question"), ("assistant", "Réponse")]


async def test_a_failed_transcription_releases_the_reply(chat: ConversationRef) -> None:
    relay = Relay(FakeBrowser(), FakeUpstream(), chat)
    await relay.handle({"type": "input_audio_buffer.committed", "item_id": "u2"})
    await relay.handle(
        {
            "type": "response.done",
            "response": {"output": [{"type": "message", "content": [{"transcript": "Seule"}]}]},
        }
    )
    assert await _lines(chat) == []
    await relay.handle(
        {"type": "conversation.item.input_audio_transcription.failed", "item_id": "u2"}
    )
    assert await _lines(chat) == [("assistant", "Seule")]


async def _display(chat: ConversationRef, monkeypatch: pytest.MonkeyPatch) -> None:
    async def shown(_name: str, _arguments: str, _ctx: ToolContext) -> ToolResult:
        return ToolResult("Affiché.")

    monkeypatch.setattr(relay_module, "run_tool", shown)


async def test_a_display_tool_after_speaking_asks_for_no_new_answer(
    chat: ConversationRef, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _display(chat, monkeypatch)
    upstream = FakeUpstream()
    output = [_spoken("Voilà."), _call("suggest_followups")]
    await Relay(FakeBrowser(), upstream, chat).handle(
        {"type": "response.done", "response": {"output": output}}
    )
    assert {"type": "response.create"} not in upstream.sent


async def test_a_display_tool_alone_still_gets_an_answer(
    chat: ConversationRef, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _display(chat, monkeypatch)
    upstream = FakeUpstream()
    await Relay(FakeBrowser(), upstream, chat).handle(
        {"type": "response.done", "response": {"output": [_call("show_visual")]}}
    )
    assert upstream.sent[-1] == {"type": "response.create"}


async def test_picked_text_is_said_for_the_user(chat: ConversationRef) -> None:
    upstream = FakeUpstream()
    relay = Relay(FakeBrowser([{"type": "jarvis.say", "text": " Et ensuite ? "}]), upstream, chat)
    await relay.handle({"type": "response.created"})
    with pytest.raises(RuntimeError):
        await relay._up()
    assert [e["type"] for e in upstream.sent] == [
        "response.cancel",
        "conversation.item.create",
        "response.create",
    ]
    assert upstream.sent[1]["item"]["content"] == [{"type": "input_text", "text": "Et ensuite ?"}]
    assert await _lines(chat) == [("user", "Et ensuite ?")]


async def test_a_question_without_suggestions_gets_them_looked_for(
    chat: ConversationRef, monkeypatch: pytest.MonkeyPatch
) -> None:
    looked: list[str] = []

    async def propose(reply: str, _tell: Any) -> None:
        looked.append(reply)

    monkeypatch.setattr(followups, "propose", propose)
    relay = Relay(FakeBrowser(), FakeUpstream(), chat)
    for text in ("C'est fait.", "Le rollback ou les index ?"):
        await relay.handle({"type": "response.done", "response": {"output": [_spoken(text)]}})
    await asyncio.gather(*relay.tools.background)
    assert looked == ["Le rollback ou les index ?"]


async def test_jarvis_hearing_itself_is_dropped_with_its_reply(chat: ConversationRef) -> None:
    upstream, browser = FakeUpstream(), FakeBrowser()
    relay = Relay(browser, upstream, chat)
    events: list[dict[str, Any]] = [
        {"type": "response.audio_transcript.delta", "delta": "Exactement, tout s'emboîte bien."},
        {"type": "input_audio_buffer.speech_started", "item_id": "u1"},
        {"type": "input_audio_buffer.committed", "item_id": "u1"},
        {"type": "response.created", "response": {"id": "r1"}},
        {"type": "response.output_item.added", "response_id": "r1", "item": {"id": "a1"}},
    ]
    relay.echo.playback(True)
    for event in events:
        await relay.handle(event)
    await relay.handle(
        {
            "type": "conversation.item.input_audio_transcription.completed",
            "item_id": "u1",
            "transcript": "Exactement, tout s'emboite bien.",
        }
    )
    await relay.handle(
        {
            "type": "response.done",
            "response": {"id": "r1", "output": [_spoken("Parfait !") | {"id": "a1"}]},
        }
    )
    assert [e["type"] for e in upstream.sent] == [
        "response.cancel",
        "conversation.item.delete",
        "conversation.item.delete",
    ]
    assert browser.got[-1] == {
        "type": "jarvis.echo",
        "reason": "echo",
        "item_id": "u1",
        "cancelled": True,
        "items": ["a1"],
    }
    assert await _lines(chat) == []


async def _turn(relay: Relay, item_id: str, said: str) -> None:
    await relay.handle({"type": "input_audio_buffer.committed", "item_id": item_id})
    await relay.handle(
        {
            "type": "conversation.item.input_audio_transcription.completed",
            "item_id": item_id,
            "transcript": said,
        }
    )


async def test_pause_drops_what_is_heard_until_resumed(chat: ConversationRef) -> None:
    upstream, browser = FakeUpstream(), FakeBrowser()
    relay = Relay(browser, upstream, chat, {"type": "azure_semantic_vad"})
    await _turn(relay, "u1", "Jarvis, pause.")
    assert relay.paused
    update = next(e for e in upstream.sent if e["type"] == "session.update")
    assert update["session"]["turn_detection"]["create_response"] is False
    await _turn(relay, "u2", "Je parle à quelqu'un d'autre.")
    await _turn(relay, "u3", "Reprends.")
    assert not relay.paused
    await _turn(relay, "u4", "Quel temps fait-il ?")
    assert await _lines(chat) == [("user", "Quel temps fait-il ?")]
    commands = [e["name"] for e in browser.got if e["type"] == "jarvis.command"]
    assert commands == ["pause", "resume"]


async def test_a_reply_started_while_paused_is_cancelled(chat: ConversationRef) -> None:
    upstream = FakeUpstream()
    relay = Relay(FakeBrowser(), upstream, chat)
    relay.paused = True
    await relay.handle({"type": "input_audio_buffer.committed", "item_id": "u1"})
    await relay.handle({"type": "response.created", "response": {"id": "r1"}})
    assert upstream.sent[0] == {"type": "response.cancel"}


async def test_a_command_heard_before_its_reply_starts_still_cancels_it(
    chat: ConversationRef,
) -> None:
    upstream = FakeUpstream()
    relay = Relay(FakeBrowser(), upstream, chat, {"type": "azure_semantic_vad"})
    await _turn(relay, "u1", "Mets en pause.")
    await relay.handle({"type": "response.created", "response": {"id": "r1"}})
    await relay.handle(
        {"type": "response.done", "response": {"id": "r1", "output": [_spoken("D'accord.")]}}
    )
    assert {"type": "response.cancel"} in upstream.sent
    assert await _lines(chat) == []


async def test_a_reply_announced_before_its_turn_is_tied_to_it(chat: ConversationRef) -> None:
    upstream = FakeUpstream()
    relay = Relay(FakeBrowser(), upstream, chat, {"type": "azure_semantic_vad"})
    await relay.handle({"type": "response.created", "response": {"id": "r1"}})
    await _turn(relay, "u1", "Pause.")
    await relay.handle(
        {
            "type": "response.done",
            "response": {"id": "r1", "output": [_spoken("On fait une pause.")]},
        }
    )
    assert {"type": "response.cancel"} in upstream.sent
    assert await _lines(chat) == []


async def test_a_word_heard_while_jarvis_answers_is_taken_for_its_echo(
    chat: ConversationRef,
) -> None:
    relay = Relay(FakeBrowser(), FakeUpstream(), chat)
    await relay.handle({"type": "response.created", "response": {"id": "r0"}})
    await relay.handle({"type": "input_audio_buffer.speech_started", "item_id": "u1"})
    await _turn(relay, "u1", "Tu es.")
    assert await _lines(chat) == []


async def test_a_delegation_answered_aloud_asks_for_no_new_answer(
    chat: ConversationRef,
) -> None:
    """Hybrid engine: ask_precursor hands the request over and returns at once."""
    upstream = FakeUpstream()
    relay = Relay(FakeBrowser(), upstream, chat)
    handed: list[tuple[str, str]] = []

    async def delegate(request: str, call_id: str) -> None:
        handed.append((request, call_id))

    relay.tools.delegate = delegate
    call = {
        "type": "function_call",
        "name": "ask_precursor",
        "call_id": "c7",
        "arguments": json.dumps({"request": "La météo à Lyon"}),
    }
    await relay.handle(
        {"type": "response.done", "response": {"output": [_spoken("Je regarde."), call]}}
    )
    await asyncio.gather(*relay.tools.background)
    assert handed == [("La météo à Lyon", "c7")]
    assert {"type": "response.create"} not in upstream.sent
    outputs = [
        e["item"]["output"] for e in upstream.sent if e.get("type") == "conversation.item.create"
    ]
    assert outputs and "répondra lui-même à voix haute" in outputs[0]


async def test_woken_by_its_name_it_says_a_word_or_two(chat: ConversationRef) -> None:
    upstream = FakeUpstream()
    relay = Relay(FakeBrowser([{"type": relay_module.GREET}]), upstream, chat)
    with pytest.raises(RuntimeError):  # the fake page closes after its events
        await relay._up()
    response = {"instructions": relay_module.GREETING}
    assert upstream.sent == [{"type": "response.create", "response": response}]


async def test_no_greeting_while_paused(chat: ConversationRef) -> None:
    upstream = FakeUpstream()
    relay = Relay(FakeBrowser(), upstream, chat)
    relay.paused = True
    await relay.greet()
    assert upstream.sent == []


def test_the_users_greeting_is_said_word_for_word() -> None:
    assert relay_module.greeting_instructions("") == relay_module.GREETING
    assert "« À votre service. »" in relay_module.greeting_instructions(" À votre service. ")
