"""The session Jarvis asks Voice Live for, and its settings."""

from __future__ import annotations

from precursor.plugin_api import ChatLine, ConversationRef
from precursor_jarvis.config import JarvisSettings
from precursor_jarvis.session import instructions, session_config, voice
from precursor_jarvis.tools import TOOLS, run_tool


def test_instructions_carry_recent_work_history_and_user_notes() -> None:
    settings = JarvisSettings(extra_instructions="Tutoie-moi.")
    recent = [ConversationRef("topic", 1, "p", "Budget 2027", "u")]
    text = instructions(settings, recent, [ChatLine("user", "On parlait du budget")])
    assert "Tutoie-moi." in text
    assert "Budget 2027" in text
    assert "On parlait du budget" in text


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


async def test_bad_tool_calls_get_a_spoken_answer() -> None:
    assert "inconnu" in (await run_tool("nope", "{}")).output
    assert "illisibles" in (await run_tool("search_precursor", "{")).output
    assert "brief" in (await run_tool("start_conversation", '{"kind": "boat"}')).output
