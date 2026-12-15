"""Jarvis's voice sessions: opened, resumed, named or dropped when they end."""

from __future__ import annotations

from datetime import datetime
from typing import Any

import pytest

from precursor.backend.db import SessionLocal, init_db
from precursor.plugin_api import ChatLine, append_chat_message, owned_chats
from precursor_jarvis import sessions
from precursor_jarvis.config import PLUGIN_ID


@pytest.fixture(autouse=True)
async def _db() -> None:
    await init_db()


def test_titles() -> None:
    title = sessions.default_title(datetime(2026, 12, 15, 9, 5))
    assert title == "Session vocale · 15/12 09:05"
    assert sessions.is_default_title(title)
    assert sessions.clean_title(" « Budget 2027 ».\nautre ") == "Budget 2027"


def test_a_session_is_named_only_after_a_real_exchange() -> None:
    assert (
        sessions.title_prompt([ChatLine("user", "Bonjour"), ChatLine("assistant", "Salut")]) is None
    )
    prompt = sessions.title_prompt([ChatLine("user", "Météo ?"), ChatLine("user", "Et demain ?")])
    assert prompt is not None and "User: Météo ?" in prompt


async def test_empty_sessions_go_and_used_ones_are_named(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_title(*_: Any, **__: Any) -> str:
        return "Météo du week-end"

    monkeypatch.setattr(sessions, "generate_text", fake_title)
    async with SessionLocal() as session:
        empty, resumed = await sessions.open_session(session, None)
        used, _ = await sessions.open_session(session, None)
        for text in ("Quel temps demain ?", "Et dimanche ?"):
            await append_chat_message(session, used.id, "user", text)
    assert not resumed
    await sessions.close_session(empty)
    await sessions.close_session(used)
    async with SessionLocal() as session:
        listed = {c.chat.public_id: c.chat.title for c in await owned_chats(session, PLUGIN_ID)}
        again, resumed = await sessions.open_session(session, used.public_id)
        lines = await sessions.previous_lines(session, again, resumed, 10)
    assert empty.public_id not in listed
    assert listed[used.public_id] == "Météo du week-end"
    assert resumed and again.public_id == used.public_id
    assert [line.content for line in lines] == ["Quel temps demain ?", "Et dimanche ?"]


async def test_a_new_session_remembers_the_last_one_and_refuses_foreign_ids() -> None:
    async with SessionLocal() as session:
        first, _ = await sessions.open_session(session, None)
        await append_chat_message(session, first.id, "user", "On parlait du budget")
        second, resumed = await sessions.open_session(session, "not-a-jarvis-chat")
        lines = await sessions.previous_lines(session, second, resumed, 10)
    assert not resumed and second.public_id != first.public_id
    assert [line.content for line in lines] == ["On parlait du budget"]
