from __future__ import annotations

import asyncio
from types import SimpleNamespace as NS
from typing import Any

import pytest

from precursor import plugin_api
from precursor_jarvis import compat, sessions
from precursor_jarvis import relay as relay_module


async def test_the_session_is_named_after_a_few_turns(monkeypatch: pytest.MonkeyPatch) -> None:
    named: list[str] = []
    told: list[dict[str, Any]] = []

    async def append(*_a: Any, **_k: Any) -> None:
        return None

    async def name(chat: Any) -> str:
        named.append(chat.public_id)
        return "Météo et réunions"

    async def tell(event: dict[str, Any]) -> None:
        told.append(event)

    monkeypatch.setattr(compat, "store_line", append)
    monkeypatch.setattr(sessions, "name_session", name)
    relay = relay_module.Relay(NS(), NS(), NS(id=1, public_id="p1", kind="chat"))  # type: ignore[arg-type]
    relay._tell = tell  # type: ignore[method-assign]
    for i in range(relay_module.NAME_AFTER + 2):
        await relay._store("user", f"question {i}")
        await relay._store("assistant", f"réponse {i}")
    await asyncio.sleep(0)
    await asyncio.gather(*relay.tools.background)
    assert named == ["p1"]  # once, at the third turn
    assert told == [{"type": "jarvis.named", "public_id": "p1", "title": "Météo et réunions"}]


async def test_the_list_mixes_jarvis_chats_and_the_users_conversations(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import UTC, datetime

    from precursor_jarvis import compat

    def ref(pid: str, kind: str = "chat") -> Any:
        return NS(public_id=pid, kind=kind, id=1, title=pid, url="u")

    async def owned(_s: Any, _owner: str, limit: int = 50) -> list[Any]:
        return [
            NS(
                chat=ref("mine"),
                created_at=datetime(2026, 12, 16, 9),
                updated_at=datetime(2026, 12, 16, 9),
            )
        ]

    async def spoke(_s: Any, _prefix: str, _limit: int) -> list[Any]:
        at = datetime(2026, 12, 16, 10, tzinfo=UTC)
        return [
            NS(conversation=ref("topic", "topic"), last_activity=at),
            NS(conversation=ref("mine"), last_activity=at),
        ]

    monkeypatch.setattr(compat, "ANY_CONVERSATION", True)
    monkeypatch.setattr(sessions, "owned_chats", owned)
    monkeypatch.setattr(plugin_api, "plugin_conversations", spoke, raising=False)
    found = await sessions.listed(None, 10)  # type: ignore[arg-type]
    assert [(i.conversation.public_id, i.owned) for i in found] == [
        ("topic", False),
        ("mine", True),
    ]
