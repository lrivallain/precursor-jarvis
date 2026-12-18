"""Reading a reply aloud: the text made speakable and cut, kept, and streamed as MP3."""

from __future__ import annotations

from collections.abc import AsyncIterator, Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from precursor.plugin_api import SpeechServiceAuth, get_session
from precursor_jarvis import reading, reading_router
from precursor_jarvis.config import DEFAULT_VOICE, JarvisSettings
from precursor_jarvis.reading import Readings, chunks, tts_voice


def test_chunks_leave_out_code_tables_and_canvases() -> None:
    text = (
        "**Voici** le plan.\n\n```py\nprint(1)\n```\n| a | b |\n|---|---|\n"
        '```canvas\n{"path": "x.html"}\n```\nEnsuite, on [vérifie](/t/abc) le budget !'
    )
    said = " ".join(chunks(text))
    assert said == "Voici le plan. Ensuite, on vérifie le budget !"


def test_the_first_sentence_comes_alone_then_sentences_are_grouped() -> None:
    text = "Premier point. Deuxième point. Troisième point. " + "Long " * 30 + "fin."
    parts = chunks(text, size=40)
    assert parts[0] == "Premier point."
    assert parts[1] == "Deuxième point. Troisième point."
    assert parts[2].startswith("Long") and parts[2].endswith("fin.")


def test_an_unclosed_code_block_does_not_swallow_the_rest() -> None:
    assert chunks("Le début.\n```py\nx = 1") == ["Le début."]


def test_text_without_words_reads_as_nothing() -> None:
    assert chunks("```py\nx = 1\n```\n| a |\n---") == []
    with pytest.raises(reading.NothingToRead):
        Readings().add("```\ncode\n```")


def test_native_voices_fall_back_to_the_default_azure_voice() -> None:
    assert tts_voice("fr-FR-Remy:DragonHDLatestNeural") == "fr-FR-Remy:DragonHDLatestNeural"
    assert tts_voice("alloy") == DEFAULT_VOICE


def test_readings_keep_the_last_few_for_a_while(monkeypatch: pytest.MonkeyPatch) -> None:
    now = [100.0]
    monkeypatch.setattr("precursor_jarvis.reading.time.monotonic", lambda: now[0])
    kept = Readings(ttl=10, kept=2)
    first, second, third = (kept.add(f"Message {n}.") for n in range(3))
    assert kept.get(first) is None  # pushed out by the third
    assert kept.get(second) == ["Message 1."]
    now[0] += 11
    assert kept.get(third) is None  # expired


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    said: list[tuple[str, str, str, str]] = []

    async def fake_synthesize(
        _client: Any, _auth: Any, text: str, voice: str, language: str, fmt: str
    ) -> AsyncIterator[bytes]:
        said.append((text, voice, language, fmt))
        yield f"[{text}]".encode()

    async def fake_auth(_session: Any) -> SpeechServiceAuth:
        return SpeechServiceAuth(host="speech.example", headers={}, language="fr-FR")

    async def fake_settings(_session: Any) -> JarvisSettings:
        return JarvisSettings(voice="en-US-Ava:DragonHDLatestNeural", language="en-US")

    async def no_session() -> AsyncIterator[None]:
        yield None

    monkeypatch.setattr(reading, "synthesize", fake_synthesize)
    monkeypatch.setattr(reading_router, "resolve_speech_service_auth", fake_auth)
    monkeypatch.setattr(reading_router, "load_settings", fake_settings)
    app = FastAPI()
    app.include_router(reading_router.router)
    app.dependency_overrides[get_session] = no_session
    with TestClient(app) as test_client:
        test_client.said = said  # type: ignore[attr-defined]
        yield test_client


def test_a_posted_reply_streams_as_mp3_in_order(client: TestClient) -> None:
    created = client.post("/api/jarvis/readings", json={"text": "Bonjour. Voici **la** suite."})
    assert created.status_code == 201
    url = created.json()["url"]
    assert url == f"/api/jarvis/readings/{created.json()['id']}/audio"

    played = client.get(url)
    assert played.status_code == 200
    assert played.headers["content-type"] == "audio/mpeg"
    assert played.content == b"[Bonjour.][Voici la suite.]"
    said = client.said  # type: ignore[attr-defined]
    assert {(voice, language, fmt) for _, voice, language, fmt in said} == {
        ("en-US-Ava:DragonHDLatestNeural", "en-US", reading.MP3_FORMAT)
    }


def test_a_reply_with_nothing_to_say_is_refused(client: TestClient) -> None:
    assert client.post("/api/jarvis/readings", json={"text": "```\nx\n```"}).status_code == 422


def test_an_unknown_reading_is_not_found(client: TestClient) -> None:
    assert client.get("/api/jarvis/readings/nope/audio").status_code == 404
