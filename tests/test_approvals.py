from __future__ import annotations

import json
from types import SimpleNamespace as NS
from typing import Any

import pytest

from precursor import plugin_api
from precursor_jarvis import approvals
from precursor_jarvis import relay as relay_module


def intent(action: str, risk: str | None = "low", id_: int = 1) -> Any:
    return NS(
        id=id_,
        kind="intent",
        tool_name="request_approval",
        server="",
        action=action,
        reason="écrit sur GitHub",
        risk=risk,
    )


def test_a_request_is_read_out_with_its_risk_and_a_question() -> None:
    one = approvals.spoken([intent("Ajouter le label à l'issue 652.")])
    assert (
        one
        == "Precursor demande ton accord pour : Ajouter le label à l'issue 652, risque faible. Tu confirmes ?"
    )
    tool = NS(
        id=2,
        kind="tool",
        tool_name="github.merge_pull_request",
        server="github",
        action=None,
        risk=None,
    )
    both = approvals.spoken([intent("Fermer l'issue", risk=None), tool])
    assert both.startswith(
        "Precursor demande ton accord pour 2 actions : Fermer l'issue ; utiliser github.merge_pull_request"
    )
    assert approvals.spoken([]) == ""
    assert approvals.for_page([intent("X")]) == [
        {"id": 1, "title": "X", "reason": "écrit sur GitHub", "risk": "risque faible"}
    ]


class _Up:
    def __init__(self) -> None:
        self.sent: list[dict[str, Any]] = []

    async def send(self, raw: str) -> None:
        self.sent.append(json.loads(raw))


def _relay() -> tuple[relay_module.Relay, list[dict[str, Any]], _Up]:
    told: list[dict[str, Any]] = []
    up = _Up()
    relay = relay_module.Relay(NS(), up, NS(id=5, public_id="p", kind="chat"))  # type: ignore[arg-type]

    async def tell(event: dict[str, Any]) -> None:
        told.append(event)

    relay._tell = tell  # type: ignore[method-assign]
    return relay, told, up


async def test_a_yes_is_recorded_then_the_turn_resumes(monkeypatch: pytest.MonkeyPatch) -> None:
    decided: list[tuple[int, bool, str | None]] = []

    async def decide_all(conversation: Any, approve: bool, note: str | None = None) -> int:
        decided.append((conversation.id, approve, note))
        return 0

    async def resume(owner: str, chat_id: int, **_kw: Any) -> Any:
        return NS(reply="Label ajouté.", awaiting_approval=False)

    monkeypatch.setattr(approvals, "supported", lambda: True)
    monkeypatch.setattr(approvals, "decide_all", decide_all)
    monkeypatch.setattr(plugin_api, "resume_assistant", resume, raising=False)
    relay, told, _up = _relay()
    assert await relay.approve(True, "vas-y") == ("Label ajouté.", False)
    assert decided == [(5, True, "vas-y")]
    assert told == [{"type": "jarvis.approvals", "items": []}]


async def test_an_older_precursor_sends_the_user_to_the_conversation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(approvals, "supported", lambda: False)
    relay, told, _up = _relay()
    text, quiet = await relay.approve(True)
    assert "valider dans la conversation" in text and not quiet and told == []


async def test_the_dock_buttons_answer_and_the_model_says_the_rest(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    relay, _told, up = _relay()

    async def approve(yes: bool, note: str | None = None) -> tuple[str, bool]:
        return ("C'est annulé." if not yes else "ok"), False

    monkeypatch.setattr(relay, "approve", approve)
    await relay.approved_from_page({"type": approvals.APPROVE, "approve": False})
    assert up.sent[0]["item"]["content"][0]["text"].endswith("C'est annulé.")
    assert up.sent[1] == {"type": "response.create"}
