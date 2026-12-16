"""Jarvis's voice sessions: one chat each, listed newest first, resumable.

A session starts when the page opens the voice WebSocket and ends when it
closes. One that heard nothing is deleted; one that did gets a title from
what was said, unless the user named it.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from precursor import plugin_api
from precursor.plugin_api import (
    ChatLine,
    ConversationRef,
    LLMCallFailed,
    OwnedChat,
    PluginConversationError,
    SessionLocal,
    create_chat,
    discard_chat,
    find_conversation,
    generate_text,
    owned_chats,
    recent_chat_messages,
    rename_chat,
)
from precursor_jarvis import compat
from precursor_jarvis.config import PLUGIN_ID
from precursor_jarvis.session import CHAT_PROMPT

logger = logging.getLogger(__name__)

TITLE_PREFIX = "Session vocale"
_LISTED = 200
_TITLE_FROM = 16

_TITLE_SYSTEM = """\
You name a voice conversation for a list of past sessions. Return a title of \
3 to 6 words in the conversation's language, naming its main subject, without \
quotes or final punctuation. Return only the title."""


def default_title(now: datetime | None = None) -> str:
    moment = now or datetime.now().astimezone()
    return f"{TITLE_PREFIX} · {moment:%d/%m %H:%M}"


def is_default_title(title: str) -> bool:
    return title.startswith(TITLE_PREFIX)


async def sessions(session: AsyncSession, limit: int = 50) -> list[OwnedChat]:
    return await owned_chats(session, PLUGIN_ID, limit=limit)


async def owned(session: AsyncSession, public_id: str) -> ConversationRef | None:
    for item in await owned_chats(session, PLUGIN_ID, limit=_LISTED):
        if item.chat.public_id == public_id:
            return item.chat
    return None


async def open_session(
    session: AsyncSession, resume: str | None, name: str = "Jarvis"
) -> tuple[ConversationRef, bool]:
    """The conversation to talk in: ``resume`` (one of Jarvis's chats, or, since
    #657, any topic or chat: "Discuter avec Jarvis"), else a new chat."""
    if resume and (chat := await owned(session, resume)) is not None:
        return chat, True
    if resume and compat.ANY_CONVERSATION:
        ref = await find_conversation(session, resume)
        if ref is not None and ref.kind in ("topic", "chat"):
            return ref, True
    prompt = CHAT_PROMPT.replace("Jarvis", name)
    return await create_chat(session, PLUGIN_ID, title=default_title(), system_prompt=prompt), False


async def lines(session: AsyncSession, conversation: ConversationRef, limit: int) -> list[ChatLine]:
    """A topic's or chat's last lines (a chat's only, on an older Precursor)."""
    if compat.ANY_CONVERSATION:
        return await plugin_api.recent_messages(session, conversation, limit=limit)
    return await recent_chat_messages(session, conversation.id, limit=limit)


async def previous_lines(
    session: AsyncSession, chat: ConversationRef, resumed: bool, limit: int
) -> list[ChatLine]:
    """What the model is reminded of: this session when resumed, else the last one."""
    if resumed:
        return await lines(session, chat, limit)
    for item in await owned_chats(session, PLUGIN_ID, limit=2):
        if item.chat.public_id != chat.public_id:
            return await recent_chat_messages(session, item.chat.id, limit=limit)
    return []


@dataclass(frozen=True)
class Listed:
    """A conversation in Jarvis's list: one of its chats, or any where it spoke."""

    conversation: ConversationRef
    created_at: datetime
    updated_at: datetime
    #: One of Jarvis's own chats (it may rename or archive it), not the user's.
    owned: bool = True


async def listed(session: AsyncSession, limit: int = 50) -> list[Listed]:
    """Jarvis's chats and (since #657) every topic or chat where it spoke, newest first."""
    found = {
        item.chat.public_id: Listed(item.chat, item.created_at, item.updated_at)
        for item in await owned_chats(session, PLUGIN_ID, limit=limit)
    }
    if compat.ANY_CONVERSATION:
        for item in await plugin_api.plugin_conversations(session, f"{PLUGIN_ID}.", limit):
            ref = item.conversation
            if ref.public_id not in found:
                found[ref.public_id] = Listed(
                    ref, item.last_activity, item.last_activity, owned=False
                )
    return sorted(found.values(), key=lambda i: _aware(i.updated_at), reverse=True)[:limit]


def _aware(moment: datetime) -> datetime:
    """A chat's times are stored naive UTC; the activity list's are aware."""
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def title_prompt(lines: list[ChatLine]) -> str | None:
    """The exchange to name, or None when the user said too little to name it."""
    if sum(1 for line in lines if line.role == "user") < 2:
        return None
    return "\n".join(
        f"{'User' if line.role == 'user' else 'Assistant'}: {line.content[:300]}" for line in lines
    )


def clean_title(text: str) -> str:
    title = text.strip().splitlines()[0] if text.strip() else ""
    return title.strip(" \"'«».").strip()[:80]


def model_selection(spec: str) -> dict[str, object] | None:
    """``provider/model[/effort]`` as a chat's ``llm_selection``; None when empty or malformed."""
    parts = [p.strip() for p in spec.split("/")]
    if len(parts) < 2 or not parts[0] or not parts[1]:
        return None
    effort = parts[2] if len(parts) > 2 else ""
    return {"provider": parts[0], "model": parts[1], "reasoning_effort": effort}


async def use_model(session: AsyncSession, chat: ConversationRef, spec: str) -> None:
    """On an older Precursor only: since #657 the model goes with each turn instead,
    and a topic's or chat's own model is never changed."""
    if compat.ANY_CONVERSATION or chat.kind != "chat":
        return
    selection = model_selection(spec)
    if selection is None:
        return
    from precursor.backend.models import Chat  # deferred: prototype reach into the app

    row = await session.get(Chat, chat.id)
    if row is not None:
        row.llm_selection = json.dumps(selection)
        await session.commit()


async def name_session(chat: ConversationRef) -> str | None:
    """Name the session (and its chat) from what was said, if it still has its default
    name and enough was said; the new name, or None."""
    try:
        async with SessionLocal() as session:
            current = await owned(session, chat.public_id)
            if current is None or not is_default_title(current.title):
                return None
            prompt = title_prompt(await recent_chat_messages(session, chat.id, limit=_TITLE_FROM))
            if prompt is None:
                return None
            title = clean_title(
                await generate_text(
                    session, system=_TITLE_SYSTEM, prompt=prompt, usage_source="jarvis"
                )
            )
            if not title:
                return None
            await rename_chat(session, PLUGIN_ID, chat.public_id, title)
            return title
    except (LLMCallFailed, PluginConversationError) as exc:
        logger.info("Jarvis session left as is: %s", exc)
        return None


async def close_session(chat: ConversationRef) -> None:
    """Delete the session if nothing was said, else name it if it still has its default name."""
    try:
        async with SessionLocal() as session:
            if await discard_chat(session, PLUGIN_ID, chat.public_id):
                return
    except PluginConversationError as exc:
        logger.info("Jarvis session left as is: %s", exc)
        return
    await name_session(chat)
