"""Tools that bring what was done elsewhere into Jarvis's session.

An existing canvas shown in the conversation, a live session read back, a
link kept in the conversation to a topic, chat, agent, live session, canvas or
message. What they add to the session's chat is stored as Jarvis's
(``kinds.VOICE``), so the chat view names it.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from precursor.plugin_api import (
    CanvasEntry,
    ConversationRef,
    SessionLocal,
    find_canvases,
    find_reference,
    get_canvas,
    read_live_session,
)
from precursor_jarvis import canvas_reading, compat
from precursor_jarvis.kinds import VOICE

if TYPE_CHECKING:
    from precursor_jarvis.tools import ToolContext, ToolResult

#: What a live session digest may hold of its transcript, in lines.
_TRANSCRIPT_LINES = 20
_MAX_CHARS = 6000
#: Reference kinds the page opens as a conversation (its "opened" chips).
_CONVERSATIONS = ("topic", "chat", "agent")


def _result(output: str, opened: ConversationRef | None = None) -> ToolResult:
    from precursor_jarvis.tools import ToolResult  # tools registers these handlers

    return ToolResult(output, opened=opened)


async def _canvas(value: str) -> tuple[CanvasEntry | None, list[CanvasEntry]]:
    """The canvas ``value`` names (a link, a ```canvas block), else the best match
    for it as words, with the other matches."""
    async with SessionLocal() as session:
        ref = await find_reference(session, value)
        if ref is not None and ref.kind == "canvas":
            return await get_canvas(session, ref.public_id), []
    found = await find_canvases(value, limit=4)
    return (found[0], found[1:]) if found else (None, [])


async def show_canvas(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    """Show an existing canvas (made in any topic or chat) in this conversation."""
    value = str(args.get("canvas", "")).strip()
    if not value:
        return _result("Il faut le canvas : son lien, ou des mots pour le retrouver.")
    entry, others = await _canvas(value)
    if entry is None:
        return _result("Aucun canvas trouvé pour cette demande.")
    where = f" (de « {entry.conversation.title} »)" if entry.conversation else ""
    async with SessionLocal() as session:
        await compat.store_line(
            session, ctx.chat, "assistant", f"{entry.title}{where}\n\n{entry.embed}", kind=VOICE
        )
    await ctx.tell(
        {
            "type": "jarvis.visual",
            "id": entry.fence,
            "status": "ready",
            "title": entry.title,
            "url": entry.raw_url,
        }
    )
    more = "".join(f"\n- autre canvas possible : « {o.title} » ({o.url})" for o in others)
    words = await canvas_reading.canvas_words(f"```canvas\n{entry.fence}\n```", 5000)
    return _result(
        f"Canvas « {entry.title} »{where} affiché à l'écran et ajouté à la session.{more}"
        + (f"\n\n{words}" if words else "")
    )


async def read_live(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    """A live session (meeting) read back: summary, notes, insights, last lines."""
    value = str(args.get("live", "")).strip()
    async with SessionLocal() as session:
        ref = await find_reference(session, value) if value else None
        key: int | str = ref.public_id if ref is not None and ref.kind == "live" else value
        digest = await read_live_session(session, key, transcript_lines=_TRANSCRIPT_LINES)
    if digest is None:
        return _result("Session live introuvable : passe par search_precursor pour la trouver.")
    parts = [f"Session live « {digest.ref.title} » ({digest.status}, lien {digest.ref.url})"]
    if digest.started_at:
        parts.append(f"Début : {digest.started_at:%d/%m/%Y %H:%M}")
    if digest.summary:
        parts.append(f"Résumé : {digest.summary}")
    if digest.notes.strip():
        parts.append(f"Notes : {digest.notes.strip()}")
    parts.extend(f"- [{i.kind}] {i.content}" for i in digest.insights)
    if digest.transcript:
        parts.append(
            f"Derniers échanges ({len(digest.transcript)} sur {digest.transcript_total}) :"
        )
        parts.extend(f"{line.speaker or '?'} : {line.text}" for line in digest.transcript)
    return _result("\n".join(parts)[:_MAX_CHARS])


async def open_reference(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    """Keep a link to anything in Precursor in the session, and show it on screen."""
    value = str(args.get("conversation", "")).strip()
    async with SessionLocal() as session:
        ref = await find_reference(session, value) if value else None
        if ref is None:
            return _result("Introuvable : donne son lien ou son id (search_precursor les donne).")
        await compat.store_line(
            session, ctx.chat, "assistant", f"[{ref.title}]({ref.url})", kind=VOICE
        )
    opened = (
        ConversationRef(ref.kind, ref.id, ref.public_id, ref.title, ref.url)  # type: ignore[arg-type]
        if ref.kind in _CONVERSATIONS
        else None
    )
    # The session goes on in the background if the user follows the link.
    return _result(f"Lien vers {ref.kind} « {ref.title} » ajouté à la session.", opened)
