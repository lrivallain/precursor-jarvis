"""Visuals Jarvis shows beside its spoken answer.

The realtime model only writes a short brief (a long HTML document in a
function call would hold its voice back for seconds). The app's own text
model turns the brief into an HTML canvas in the background while Jarvis
talks; the canvas is stored in the Jarvis chat, so it shows there too.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Awaitable, Callable
from typing import Any

from precursor.plugin_api import (
    ConversationRef,
    SessionLocal,
    canvas_guide,
    generate_text,
    write_html_canvas,
)
from precursor_jarvis import compat
from precursor_jarvis.kinds import VOICE

logger = logging.getLogger(__name__)

Tell = Callable[[dict[str, Any]], Awaitable[None]]

_SYSTEM = """\
You draw one small visual that a voice assistant shows on screen while it \
speaks. Reply with one complete, self-contained HTML document and nothing \
else: no explanation, no markdown fence.

Keep it glanceable: a chart, a comparison, a timeline, a few key figures or a \
small diagram, readable in two seconds at 480 to 720 px wide and under 420 px \
tall. Write its text in the language of the brief. Prefer inline SVG and CSS \
over libraries.

The app's guide for canvases follows; obey its theme and SDK rules.

"""

_FENCE = re.compile(r"^```(?:html)?\s*|\s*```$", re.IGNORECASE)


def clean_html(text: str) -> str:
    """The HTML document in a model reply, without a markdown fence around it."""
    body = _FENCE.sub("", text.strip())
    start = body.lower().find("<!doctype")
    if start == -1:
        start = body.lower().find("<html")
    return body[start:] if start > 0 else body


async def draw(chat: ConversationRef, visual_id: str, title: str, brief: str, tell: Tell) -> None:
    """Generate, store and announce one visual; tell the page if it fails."""
    await tell({"type": "jarvis.visual", "id": visual_id, "status": "pending", "title": title})
    try:
        async with SessionLocal() as session:
            html = clean_html(
                await generate_text(
                    session,
                    system=_SYSTEM + canvas_guide(),
                    prompt=f"Title: {title}\n\nBrief: {brief}",
                    usage_source="jarvis",
                )
            )
            if "<" not in html:
                raise ValueError("the model returned no HTML")
            canvas = await write_html_canvas(session, chat.public_id, title, html)
            await compat.store_line(
                session, chat, "assistant", f"{title}\n\n{canvas.embed}", kind=VOICE
            )
    except Exception as exc:
        logger.warning("Jarvis visual %r failed: %s", title, exc)
        await tell({"type": "jarvis.visual", "id": visual_id, "status": "failed", "title": title})
        return
    await tell(
        {
            "type": "jarvis.visual",
            "id": visual_id,
            "status": "ready",
            "title": title,
            "url": canvas.url,
        }
    )
