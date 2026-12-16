"""What this Precursor's plugin API can do, so Jarvis works on older ones too.

Since #657 a voice session can live in any topic or chat: the turn, line and
approval functions take a ``ConversationRef`` and a turn can run on its own
model. Before, they took one of Jarvis's chat ids, and the model was the chat's.
"""

from __future__ import annotations

import inspect
from typing import Any, Literal

from sqlalchemy.ext.asyncio import AsyncSession

from precursor import plugin_api
from precursor.plugin_api import ConversationRef, append_chat_message

#: Sessions in any topic or chat, a model for one turn, the conversations listed.
ANY_CONVERSATION = hasattr(plugin_api, "append_message") and hasattr(
    plugin_api, "plugin_conversations"
)


#: ``call_tool`` takes a topic or chat and follows its approval rules (#661/#662).
READS_IN_CONVERSATION = list(inspect.signature(plugin_api.call_tool).parameters)[1:2] == [
    "conversation"
]


def reads_in(conversation: ConversationRef) -> Any:
    """Where a direct read runs, by whose approval rules: the session's topic or chat
    (since #662), else its chat's id (None for a topic: the last chat's rules apply)."""
    if READS_IN_CONVERSATION:
        return conversation
    return chat_id_of(conversation)


def target(conversation: ConversationRef) -> Any:
    """The conversation as the plugin API takes it: the ref, or the chat's id."""
    return conversation if ANY_CONVERSATION else conversation.id


def model_kw(selection: dict[str, object] | None) -> dict[str, Any]:
    """``model=`` for one turn when this Precursor takes it (else the chat's own)."""
    return {"model": selection} if ANY_CONVERSATION and selection else {}


async def store_line(
    session: AsyncSession,
    conversation: ConversationRef,
    role: Literal["user", "assistant"],
    text: str,
    kind: str,
) -> None:
    """A line of the session under a Jarvis kind, in its topic or chat."""
    if ANY_CONVERSATION:
        await plugin_api.append_message(session, conversation, role, text, kind=kind)
    else:
        await append_chat_message(session, conversation.id, role, text, kind=kind)


def chat_id_of(conversation: ConversationRef) -> int | None:
    """The conversation's id when it is a chat (what chat-only calls take)."""
    return conversation.id if conversation.kind == "chat" else None
