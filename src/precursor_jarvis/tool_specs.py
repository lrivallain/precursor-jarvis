"""The function definitions Voice Live gets (descriptions are read by the model)."""

from __future__ import annotations

from typing import Any

_CONVERSATION = {
    "type": "string",
    "description": "The conversation's id, or a link containing it (from search_precursor or recent_conversations).",
}


def _fn(
    name: str, description: str, properties: dict[str, Any], required: list[str]
) -> dict[str, Any]:
    return {
        "type": "function",
        "name": name,
        "description": description,
        "parameters": {"type": "object", "properties": properties, "required": required},
    }


TOOLS: list[dict[str, Any]] = [
    _fn(
        "search_precursor",
        "Search the user's Precursor content (topics, chats, agents, notes, files). Returns matches with links; the user also sees them on screen.",
        {"query": {"type": "string", "description": "What to look for."}},
        ["query"],
    ),
    _fn(
        "recent_conversations",
        "List the topics and chats the user worked on most recently, with their ids.",
        {},
        [],
    ),
    _fn(
        "read_conversation",
        "Read the last exchanges of a topic, chat or agent, to summarise it or answer about it.",
        {"conversation": _CONVERSATION},
        ["conversation"],
    ),
    _fn(
        "open_conversation",
        "Put a link to a topic, chat or agent at the top of the user's screen.",
        {"conversation": _CONVERSATION},
        ["conversation"],
    ),
    _fn(
        "ask_precursor",
        "Ask Precursor's own assistant, which uses the user's tool servers by itself (listed in your instructions): Microsoft 365 through WorkIQ, home automation, web search and news, GitHub and any other MCP server. Call it for anything needing live data, the outside world or an action, before ever saying you cannot. It can take up to a minute or two: say so before calling.",
        {
            "request": {
                "type": "string",
                "description": "The full request, self-contained, written for someone who did not hear the conversation.",
            }
        },
        ["request"],
    ),
    _fn(
        "start_conversation",
        "Hand a subject over to a NEW Precursor conversation that starts working on it right away: a topic for a lasting subject, a chat for a one-off question, an agent for a task to carry out.",
        {
            "kind": {"type": "string", "enum": ["topic", "chat", "agent"]},
            "title": {"type": "string", "description": "A short title."},
            "brief": {
                "type": "string",
                "description": "The full brief, written for someone who did not hear the conversation.",
            },
        },
        ["kind", "title", "brief"],
    ),
    _fn(
        "continue_conversation",
        "Send a message to an EXISTING topic, chat or agent, which then works on it (a follow-up question, a new instruction).",
        {
            "conversation": _CONVERSATION,
            "message": {
                "type": "string",
                "description": "The message, written for that conversation, self-contained.",
            },
        },
        ["conversation", "message"],
    ),
    _fn(
        "show_visual",
        "Show a small visual on screen next to your spoken answer (chart, comparison, timeline, key figures, diagram). Call it AFTER speaking. Use it when seeing helps: numbers, structure, options side by side. It appears a few seconds later.",
        {
            "title": {"type": "string", "description": "A short title for the visual."},
            "brief": {
                "type": "string",
                "description": "What to draw, with all the data, labels and figures it needs.",
            },
        },
        ["title", "brief"],
    ),
    _fn(
        "suggest_followups",
        "Offer the user 2 or 3 short ways to continue, shown as buttons. Call it AFTER speaking, only when there are genuinely useful next steps, and always when you just offered options or asked which way to go; phrase each as the user would say it.",
        {"suggestions": {"type": "array", "items": {"type": "string"}, "maxItems": 3}},
        ["suggestions"],
    ),
]
