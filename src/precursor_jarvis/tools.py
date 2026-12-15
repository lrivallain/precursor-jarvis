"""The functions Jarvis may call, run here in the backend, never in the browser."""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from typing import Any

from precursor.plugin_api import (
    ConversationRef,
    PluginConversationError,
    SessionLocal,
    recent_conversations,
    search_content,
    start_conversation,
)

logger = logging.getLogger(__name__)

# The grounding text is read by the model, not spoken: keep it bounded.
_SEARCH_MAX_CHARS = 6000
_FOOTNOTE = re.compile(r"\[\^\d+\]")

TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "name": "search_precursor",
        "description": "Search the user's Precursor content (topics, chats, agents, notes) and return cited excerpts.",
        "parameters": {
            "type": "object",
            "properties": {"query": {"type": "string", "description": "What to look for."}},
            "required": ["query"],
        },
    },
    {
        "type": "function",
        "name": "recent_conversations",
        "description": "List the topics and chats the user worked on most recently.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "type": "function",
        "name": "start_conversation",
        "description": (
            "Hand a subject over to a new Precursor conversation that starts working on it "
            "right away: a topic for a lasting subject, a chat for a one-off question, an "
            "agent for a task to carry out."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "kind": {"type": "string", "enum": ["topic", "chat", "agent"]},
                "title": {"type": "string", "description": "A short title."},
                "brief": {
                    "type": "string",
                    "description": "The full brief, written for someone who did not hear the conversation.",
                },
            },
            "required": ["kind", "title", "brief"],
        },
    },
]


@dataclass
class ToolResult:
    """What goes back to the model, and what the page is told about."""

    output: str
    opened: ConversationRef | None = None


async def run_tool(name: str, arguments: str) -> ToolResult:
    try:
        args: dict[str, Any] = json.loads(arguments or "{}")
    except json.JSONDecodeError:
        logger.warning("Jarvis tool %s: arguments are not JSON: %r", name, arguments[:500])
        return ToolResult("Arguments illisibles.")
    if name == "search_precursor":
        return await _search(str(args.get("query", "")))
    if name == "recent_conversations":
        return await _recent()
    if name == "start_conversation":
        return await _start(args)
    return ToolResult(f"Outil inconnu : {name}.")


async def _search(query: str) -> ToolResult:
    found = await search_content(query)
    if not found.strip():
        return ToolResult("Rien trouvé dans Precursor pour cette recherche.")
    # Footnote markers ([^3]) are for the screen; the model would read them out.
    return ToolResult(_FOOTNOTE.sub("", found)[:_SEARCH_MAX_CHARS])


async def _recent() -> ToolResult:
    async with SessionLocal() as session:
        refs = await recent_conversations(session, limit=10)
    if not refs:
        return ToolResult("Aucune conversation récente.")
    return ToolResult("\n".join(f"- {ref.kind}: {ref.title}" for ref in refs))


async def _start(args: dict[str, Any]) -> ToolResult:
    kind = args.get("kind")
    brief = str(args.get("brief", "")).strip()
    if kind not in ("topic", "chat", "agent") or not brief:
        return ToolResult("Il faut un type (topic, chat ou agent) et un brief.")
    title = str(args.get("title", "")).strip() or None
    async with SessionLocal() as session:
        try:
            ref = await start_conversation(session, kind, brief, title=title)
        except PluginConversationError as exc:
            return ToolResult(f"Impossible de lancer la conversation : {exc}")
    return ToolResult(f"{kind} « {ref.title} » créé et lancé.", opened=ref)
