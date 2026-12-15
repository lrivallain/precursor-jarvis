"""Tools that bring canvases, live sessions and links from elsewhere into a session."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import select

from precursor.backend.db import init_db
from precursor.backend.models import Message
from precursor.plugin_api import ConversationRef, SessionLocal, ensure_chat
from precursor_jarvis import reference_tools
from precursor_jarvis.kinds import VOICE
from precursor_jarvis.tools import ToolContext, run_tool


@pytest.fixture(autouse=True)
async def _db() -> None:
    await init_db()


async def _ctx() -> tuple[ToolContext, list[dict[str, Any]]]:
    told: list[dict[str, Any]] = []

    async def tell(event: dict[str, Any]) -> None:
        told.append(event)

    async with SessionLocal() as session:
        chat = await ensure_chat(session, f"jarvis-test-{uuid.uuid4().hex}", title="Session")
    return ToolContext(chat=chat, tell=tell), told


async def _stored(chat: ConversationRef) -> list[tuple[str, str | None]]:
    async with SessionLocal() as session:
        rows = await session.execute(
            select(Message.content, Message.kind)
            .where(Message.chat_id == chat.id)
            .order_by(Message.id)
        )
        return [(content, kind) for content, kind in rows.all()]


def _canvas(title: str, fence: str) -> Any:
    owner = ConversationRef("topic", 1, "t1", "Budget 2027", "/t/t1")
    return SimpleNamespace(
        title=title,
        fence=fence,
        embed=f"```canvas\n{fence}\n```",
        url=f"/t/t1#{fence}",
        raw_url=f"/raw/canvas/{fence}",
        conversation=owner,
    )


async def test_show_canvas_finds_it_by_words_and_adds_it_as_jarvis(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def no_ref(_session: Any, _value: str) -> None:
        return None

    async def found(query: str, limit: int = 8) -> list[Any]:
        assert query == "graphique du budget"
        return [_canvas("Budget", "t1/budget.canvas.html"), _canvas("Old", "t1/old.canvas.html")]

    monkeypatch.setattr(reference_tools, "find_reference", no_ref)
    monkeypatch.setattr(reference_tools, "find_canvases", found)
    ctx, told = await _ctx()
    result = await run_tool("show_canvas", '{"canvas": "graphique du budget"}', ctx)
    assert "« Budget » (de « Budget 2027 »)" in result.output
    assert "« Old »" in result.output
    assert await _stored(ctx.chat) == [
        ("Budget (de « Budget 2027 »)\n\n```canvas\nt1/budget.canvas.html\n```", VOICE)
    ]
    assert told == [
        {
            "type": "jarvis.visual",
            "id": "t1/budget.canvas.html",
            "status": "ready",
            "title": "Budget",
            "url": "/raw/canvas/t1/budget.canvas.html",
        }
    ]


async def test_show_canvas_says_when_nothing_matches(monkeypatch: pytest.MonkeyPatch) -> None:
    async def no_ref(_session: Any, _value: str) -> None:
        return None

    async def nothing(_query: str, limit: int = 8) -> list[Any]:
        return []

    monkeypatch.setattr(reference_tools, "find_reference", no_ref)
    monkeypatch.setattr(reference_tools, "find_canvases", nothing)
    ctx, _told = await _ctx()
    result = await run_tool("show_canvas", '{"canvas": "rien"}', ctx)
    assert result.output.startswith("Aucun canvas")
    assert await _stored(ctx.chat) == []


async def test_read_live_session_reads_its_digest(monkeypatch: pytest.MonkeyPatch) -> None:
    ref = SimpleNamespace(
        kind="live", public_id="weekly-sync", title="Weekly sync", url="/live/weekly-sync"
    )

    async def by_link(_session: Any, value: str) -> Any:
        return ref if value == "/live/weekly-sync" else None

    async def digest(_session: Any, key: Any, *, transcript_lines: int) -> Any:
        assert key == "weekly-sync"
        return SimpleNamespace(
            ref=ref,
            status="ended",
            started_at=datetime(2026, 12, 14, 9, 30, tzinfo=UTC),
            summary="Budget validé.",
            notes="",
            insights=[SimpleNamespace(kind="decision", content="On garde le planning.")],
            transcript=[SimpleNamespace(speaker="Alex", text="Ça me va.")],
            transcript_total=42,
        )

    monkeypatch.setattr(reference_tools, "find_reference", by_link)
    monkeypatch.setattr(reference_tools, "read_live_session", digest)
    ctx, _told = await _ctx()
    result = await run_tool("read_live_session", '{"live": "/live/weekly-sync"}', ctx)
    assert "Session live « Weekly sync » (ended" in result.output
    assert "Résumé : Budget validé." in result.output
    assert "- [decision] On garde le planning." in result.output
    assert "Derniers échanges (1 sur 42)" in result.output
    assert "Alex : Ça me va." in result.output


async def test_open_reference_keeps_a_link_and_opens_only_conversations(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    refs = {
        "topic": SimpleNamespace(kind="topic", id=3, public_id="t3", title="Budget", url="/t/t3"),
        "live": SimpleNamespace(
            kind="live", id=4, public_id="sync", title="Sync", url="/live/sync"
        ),
    }

    async def lookup(_session: Any, value: str) -> Any:
        return refs.get(value)

    monkeypatch.setattr(reference_tools, "find_reference", lookup)
    ctx, _told = await _ctx()
    topic = await run_tool("open_conversation", '{"conversation": "topic"}', ctx)
    live = await run_tool("open_conversation", '{"conversation": "live"}', ctx)
    missing = await run_tool("open_conversation", '{"conversation": "nope"}', ctx)
    assert topic.opened is not None and topic.opened.public_id == "t3"
    assert live.opened is None
    assert missing.output.startswith("Introuvable")
    assert await _stored(ctx.chat) == [("[Budget](/t/t3)", VOICE), ("[Sync](/live/sync)", VOICE)]
