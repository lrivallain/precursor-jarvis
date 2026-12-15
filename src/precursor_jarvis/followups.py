"""Suggestions drawn from Jarvis's own reply when it offers options out loud.

The realtime model rarely calls `suggest_followups` on its own after speaking,
so when a reply ends on a question, a small one-shot call pulls out the
options it just offered, as the user would say them; small talk yields none.
"""

from __future__ import annotations

import json
import logging
import re

from precursor.plugin_api import LLMCallFailed, SessionLocal, generate_text
from precursor_jarvis.visuals import Tell

logger = logging.getLogger(__name__)

_SYSTEM = """\
You read the last reply of a voice assistant. If it offers the user options \
or next steps to choose from, return them as a JSON array of 2 or 3 short \
strings, each phrased as the user would say it to pick that option, in the \
reply's language (max 8 words each). If it offers no real options (small \
talk, a yes/no question, a request for missing information), return []. \
Return only the JSON array."""

_ARRAY = re.compile(r"\[.*\]", re.DOTALL)


def asks(text: str) -> bool:
    """Whether a reply ends on a question, the only time options are worth a look."""
    return text.rstrip().endswith("?")


def parse(text: str) -> list[str]:
    found = _ARRAY.search(text)
    if not found:
        return []
    try:
        items = json.loads(found.group(0))
    except json.JSONDecodeError:
        return []
    if not isinstance(items, list):
        return []
    return [str(x).strip()[:90] for x in items if str(x).strip()][:3]


async def propose(reply: str, tell: Tell) -> None:
    """Show the options a reply offered, if it offered any."""
    try:
        async with SessionLocal() as session:
            text = await generate_text(session, system=_SYSTEM, prompt=reply, usage_source="jarvis")
    except LLMCallFailed as exc:
        logger.info("Jarvis follow-ups skipped: %s", exc)
        return
    items = parse(text)
    if len(items) >= 2:
        await tell({"type": "jarvis.suggestions", "items": items})
