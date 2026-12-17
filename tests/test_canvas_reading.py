"""A canvas's words go along with a reply, so the voice model can read them out."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from precursor_jarvis import canvas_reading

REPLY = (
    "Voici la traduction.\n\n```canvas\nc1/traduction.canvas.html\n```\n\n"
    "Et le résumé :\n```canvas\nc1/resume.canvas.html\n```"
)


def test_the_canvas_blocks_of_a_reply_are_found_and_left_out_of_what_is_said() -> None:
    assert canvas_reading.fences(REPLY) == ["c1/traduction.canvas.html", "c1/resume.canvas.html"]
    assert canvas_reading.without_fences(REPLY) == "Voici la traduction.\n\n\n\nEt le résumé :"
    assert canvas_reading.fences("Pas de canvas ici.") == []


def test_a_long_canvas_is_cut_on_a_word_and_framed_to_be_read_as_is() -> None:
    note = canvas_reading.as_note("Traduction", "un deux trois quatre cinq", 12)
    assert "« Traduction »" in note and "mot pour mot" in note
    assert note.endswith("un deux […]")


async def test_the_words_of_each_canvas_come_with_the_reply(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def get_canvas(_session: Any, fence: str) -> Any:
        return SimpleNamespace(title=fence.split("/")[1].split(".")[0].capitalize())

    async def read_canvas_text(_session: Any, entry: Any) -> str:
        return f"Texte de {entry.title}."

    monkeypatch.setattr(canvas_reading, "get_canvas", get_canvas)
    monkeypatch.setattr(canvas_reading, "read_canvas_text", read_canvas_text)
    words = await canvas_reading.canvas_words(REPLY, 2000)
    assert "« Traduction »" in words and "Texte de Traduction." in words
    assert "« Resume »" in words and "Texte de Resume." in words
    assert await canvas_reading.canvas_words("Rien.", 2000) == ""


async def test_an_unreadable_canvas_is_skipped(monkeypatch: pytest.MonkeyPatch) -> None:
    async def get_canvas(_session: Any, _fence: str) -> Any:
        return None

    async def read_canvas_text(_session: Any, _entry: Any) -> str:
        raise RuntimeError("gone")

    monkeypatch.setattr(canvas_reading, "get_canvas", get_canvas)
    monkeypatch.setattr(canvas_reading, "read_canvas_text", read_canvas_text)
    assert await canvas_reading.canvas_words(REPLY, 2000) == ""
