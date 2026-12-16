"""Precursor's requests for the user's approval, read out and answered by voice.

A delegated turn may stop on an approval: a gated tool call, or the model's own
``request_approval`` (an action, a reason, a risk). Jarvis reads the request
out and shows it in the voice dock; the user's yes or no (spoken, through
``answer_approval``, or a button) is recorded, then the parked turn resumes,
read out as it is written. Needs a Precursor whose ``plugin_api`` has
``pending_approvals`` (#653); without it Jarvis only says that something waits.
"""

from __future__ import annotations

import logging
from typing import Any

from precursor import plugin_api
from precursor.plugin_api import SessionLocal
from precursor_jarvis import compat
from precursor_jarvis.config import PLUGIN_ID

logger = logging.getLogger(__name__)

#: To the page: the requests waiting (``items``), shown in the voice dock.
APPROVALS = "jarvis.approvals"
#: From the page: the user's answer to them (``approve``, optional ``note``).
APPROVE = "jarvis.approval"

_RISK = {"low": "risque faible", "medium": "risque moyen", "high": "risque élevé"}


def supported() -> bool:
    return hasattr(plugin_api, "pending_approvals")


async def waiting(conversation: Any) -> list[Any]:
    """The session chat's calls waiting for the user ([] on an older Precursor)."""
    if not supported():
        return []
    try:
        async with SessionLocal() as session:
            return list(
                await plugin_api.pending_approvals(session, PLUGIN_ID, compat.target(conversation))
            )
    except Exception as exc:  # the chat gone, a database hiccup: nothing to read out
        logger.info("Jarvis approvals: not read (%s)", exc)
        return []


def describe(item: Any) -> str:
    """One request in a few words: its action, else the tool it would run."""
    if getattr(item, "kind", "") == "intent" and getattr(item, "action", None):
        return str(item.action).strip().rstrip(".")
    tool = str(getattr(item, "tool_name", "") or "un outil")
    server = str(getattr(item, "server", "") or "")
    return f"utiliser {tool}" + (f" ({server})" if server and server not in tool else "")


def risk_of(item: Any) -> str:
    return _RISK.get(str(getattr(item, "risk", "") or "").lower(), "")


def spoken(items: list[Any]) -> str:
    """What Jarvis says: the request(s), then the question."""
    if not items:
        return ""
    parts = []
    for item in items:
        risk = risk_of(item)
        parts.append(describe(item) + (f", {risk}" if risk else ""))
    if len(parts) == 1:
        return f"Precursor demande ton accord pour : {parts[0]}. Tu confirmes ?"
    return f"Precursor demande ton accord pour {len(parts)} actions : {' ; '.join(parts)}. Tu confirmes ?"


def for_model(items: list[Any]) -> str:
    """For the realtime model: what waits, and what to do with the user's answer."""
    return (
        "Precursor attend l'accord de l'utilisateur pour : "
        + " ; ".join(describe(i) for i in items)
        + ". Quand l'utilisateur répond oui ou non (ou demande un changement), appelle "
        "answer_approval avec sa réponse ; n'appelle pas ask_precursor pour cela."
    )


def for_page(items: list[Any]) -> list[dict[str, Any]]:
    return [
        {
            "id": getattr(item, "id", None),
            "title": describe(item),
            "reason": str(getattr(item, "reason", "") or ""),
            "risk": risk_of(item),
        }
        for item in items
    ]


async def decide_all(conversation: Any, approve: bool, note: str | None = None) -> int:
    """Answer every waiting call the same way; how many still wait (should be 0)."""
    left = 0
    async with SessionLocal() as session:
        where = compat.target(conversation)
        for item in await plugin_api.pending_approvals(session, PLUGIN_ID, where):
            left = await plugin_api.decide_approval(
                session, PLUGIN_ID, where, item.id, approve=approve, feedback=note or None
            )
    return left
