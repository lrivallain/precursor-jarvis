from __future__ import annotations

import asyncio
from types import SimpleNamespace as NS
from typing import Any

import pytest

from precursor_jarvis import relay as relay_module
from precursor_jarvis import sessions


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

    monkeypatch.setattr(relay_module, "append_chat_message", append)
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
