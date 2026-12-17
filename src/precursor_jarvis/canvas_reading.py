"""What a canvas says, for the voice model to read it out.

The voice model only gets the text of Precursor's replies; a canvas is a file
next to it. Asked to read it, it had nothing to read and made a text up. So the
words of the canvases a reply shows go along with the reply.
"""

from __future__ import annotations

import logging
import re

from precursor.plugin_api import SessionLocal, get_canvas, read_canvas_text

logger = logging.getLogger(__name__)

#: A ```canvas block's body.
_FENCE = re.compile(r"```canvas[ \t]*\n(.*?)\n[ \t]*```", re.DOTALL)
#: Canvases read per reply.
_MAX_CANVASES = 2


def fences(text: str) -> list[str]:
    """The bodies of the ```canvas blocks in a reply, in order."""
    return [m.strip() for m in _FENCE.findall(text)][:_MAX_CANVASES]


def without_fences(text: str) -> str:
    """The reply without its ```canvas blocks (they say nothing aloud)."""
    return _FENCE.sub("", text).strip()


def as_note(title: str, text: str, limit: int) -> str:
    """A canvas's words, framed so the voice model reads them as they are."""
    body = text.strip()
    if len(body) > limit:
        body = body[:limit].rsplit(" ", 1)[0] + " […]"
    return (
        f"Contenu exact du canvas « {title} » (à lire mot pour mot si l'utilisateur "
        f"demande de le lire ; n'en invente rien) :\n{body}"
    )


async def canvas_words(reply: str, limit: int) -> str:
    """The words of the canvases `reply` shows, each framed by `as_note`; empty if none."""
    found = fences(reply)
    if not found:
        return ""
    notes: list[str] = []
    each = max(400, limit // len(found))
    async with SessionLocal() as session:
        for body in found:
            try:
                entry = await get_canvas(session, body)
                text = await read_canvas_text(session, entry or body)
            except Exception as exc:  # moved away, too large, not readable
                logger.info("Jarvis: canvas %r not readable: %s", body, exc)
                continue
            if text.strip():
                notes.append(as_note(entry.title if entry else "canvas", text, each))
    return "\n\n".join(notes)
