"""Suggestions pulled from a reply that offers options out loud."""

from __future__ import annotations

from typing import Any

import pytest

from precursor_jarvis import followups


def test_only_a_reply_ending_on_a_question_is_looked_at() -> None:
    assert followups.asks("On creuse le rollback ou les index ? ")
    assert not followups.asks("C'est relancé.")


def test_the_model_answer_is_read_leniently() -> None:
    assert followups.parse('```json\n["Le rollback", "Les index", " ", "A", "B"]\n```') == [
        "Le rollback",
        "Les index",
        "A",
    ]
    assert followups.parse("[]") == []
    assert followups.parse("rien") == []
    assert followups.parse('{"a": 1}') == []


async def test_options_are_shown_and_small_talk_is_not(monkeypatch: pytest.MonkeyPatch) -> None:
    answers = iter(['["Le rollback", "Les index"]', '["Oui"]'])

    async def fake(_session: Any, **_kwargs: Any) -> str:
        return next(answers)

    monkeypatch.setattr(followups, "generate_text", fake)
    told: list[dict[str, Any]] = []

    async def tell(event: dict[str, Any]) -> None:
        told.append(event)

    await followups.propose("Le rollback ou les index ?", tell)
    await followups.propose("Ça va ?", tell)
    assert told == [{"type": "jarvis.suggestions", "items": ["Le rollback", "Les index"]}]
