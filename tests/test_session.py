"""The session Jarvis asks Voice Live for, and its settings."""

from __future__ import annotations

from typing import Any

import pytest

from precursor.plugin_api import ChatLine, ConversationRef, ToolInfo, ToolServer
from precursor_jarvis.config import JarvisSettings
from precursor_jarvis.session import instructions, session_config, voice
from precursor_jarvis.tools import TOOLS, ToolContext, conversation_id, run_tool


def test_instructions_carry_recent_work_history_and_user_notes() -> None:
    settings = JarvisSettings(extra_instructions="Tutoie-moi.")
    recent = [ConversationRef("topic", 1, "p", "Budget 2027", "u")]
    text = instructions(settings, recent, [ChatLine("user", "On parlait du budget")])
    assert "Tutoie-moi." in text
    assert "Budget 2027" in text
    assert "On parlait du budget" in text


def test_instructions_list_the_tool_servers_jarvis_can_reach() -> None:
    tools = [ToolInfo(f"tool_{i}", "") for i in range(10)]
    servers = [ToolServer("home-assistant", tools), ToolServer("workiq", [ToolInfo("ask", "")])]
    text = instructions(JarvisSettings(), [], [], servers, resumed=True)
    assert "- home-assistant : tool_0" in text and "(+2)" in text
    assert "- workiq : ask" in text
    assert "jamais « je n'ai pas accès »" in text


def test_voices_are_typed_by_their_name() -> None:
    assert voice("fr-FR-Vivienne:DragonHDLatestNeural")["type"] == "azure-standard"
    assert voice("denise")["type"] == "azure-realtime-native"


def test_session_config_uses_settings_and_language() -> None:
    config = session_config(JarvisSettings(silence_ms=700), "hi", "de-DE")
    assert config["turn_detection"]["silence_duration_ms"] == 700
    assert config["turn_detection"]["languages"] == ["de", "en"]
    assert config["input_audio_transcription"]["language"] == "de-DE"
    assert config["input_audio_echo_cancellation"] == {"type": "server_echo_cancellation"}
    assert config["tools"] == TOOLS


def _ctx(told: list[dict[str, Any]]) -> ToolContext:
    async def tell(event: dict[str, Any]) -> None:
        told.append(event)

    return ToolContext(chat=ConversationRef("chat", 1, "p", "Jarvis", "u"), tell=tell)


async def test_bad_tool_calls_get_a_spoken_answer() -> None:
    ctx = _ctx([])
    assert "inconnu" in (await run_tool("nope", "{}", ctx)).output
    assert "illisibles" in (await run_tool("search_precursor", "{", ctx)).output
    assert "brief" in (await run_tool("start_conversation", '{"kind": "boat"}', ctx)).output
    assert "id" in (await run_tool("read_conversation", '{"conversation": "x"}', ctx)).output
    assert "décrire" in (await run_tool("show_visual", '{"title": "t"}', ctx)).output


def test_a_conversation_is_found_by_its_id_or_link() -> None:
    pid = "0b7e6a52-3f1c-4d2e-9a8b-1c2d3e4f5a6b"
    assert conversation_id(pid.upper()) == pid
    assert conversation_id(f"http://localhost:9011/topics/id/{pid}#m-3") == pid
    assert conversation_id("budget") is None


async def test_suggestions_go_to_the_page_three_at_most() -> None:
    told: list[dict[str, Any]] = []
    args = '{"suggestions": ["Un", " ", "Deux", "Trois", "Quatre"]}'
    assert (await run_tool("suggest_followups", args, _ctx(told))).output == "Affiché."
    assert told == [{"type": "jarvis.suggestions", "items": ["Un", "Deux", "Trois"]}]


async def test_a_request_to_precursor_runs_in_jarvis_chat(monkeypatch: pytest.MonkeyPatch) -> None:
    from precursor.plugin_api import AssistantAnswer
    from precursor_jarvis import tools

    asked: list[tuple[int, str]] = []

    async def ask(
        conversation: Any, prompt: str, *, timeout: float, kind: str | None = None
    ) -> AssistantAnswer:
        assert kind == "jarvis.delegated"
        # The session's conversation (a ref since #657; a chat id before).
        asked.append((getattr(conversation, "id", conversation), prompt))
        return AssistantAnswer("Trois réunions demain.[^1]", awaiting_approval=len(asked) > 1)

    monkeypatch.setattr(tools, "ask_assistant", ask)
    args = '{"request": "Mon agenda de demain ?"}'
    result = await run_tool("ask_precursor", args, _ctx([]))
    assert (result.output, result.opened) == ("Trois réunions demain.", None)
    assert asked[0][0] == 1 and tools.DELEGATED in asked[0][1]
    parked = await run_tool("ask_precursor", args, _ctx([]))
    assert "approbation" in parked.output and parked.opened and parked.opened.id == 1
