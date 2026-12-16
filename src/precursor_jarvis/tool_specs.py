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
        "Keep a link in this session to something in Precursor (a topic, chat, agent, live session, canvas or message) and show it on screen, for the user to open now or later. Use it whenever you talk about something the user may want to go back to.",
        {
            "conversation": {
                "type": "string",
                "description": "Its link or id, as search_precursor, recent_conversations or another tool gave it.",
            }
        },
        ["conversation"],
    ),
    _fn(
        "show_canvas",
        "Show an EXISTING canvas (a chart, table, page made earlier in any topic or chat) on screen and add it to this session. Prefer it to show_visual when the user asks for something that was already made.",
        {
            "canvas": {
                "type": "string",
                "description": "Its link, or a few words to find it by (title, what it shows).",
            }
        },
        ["canvas"],
    ),
    _fn(
        "read_live_session",
        "Read a live session (a meeting the user transcribed in Precursor): its summary, notes, insights and last exchanges, to answer about it.",
        {
            "live": {
                "type": "string",
                "description": "Its link or slug, from search_precursor (results of kind live).",
            }
        },
        ["live"],
    ),
    _fn(
        "ask_precursor",
        "Ask Precursor's own assistant, which uses the user's tool servers by itself (listed in your instructions): Microsoft 365 through WorkIQ, home automation, web search and news, GitHub and any other MCP server. It also writes detailed canvases (pages, full tables with links, reports) and updates existing ones. Call it for anything needing live data, the outside world, an action or in-depth work, before ever saying you cannot. It can take up to a minute or two: say so before calling.",
        {
            "request": {
                "type": "string",
                "description": "The full request, self-contained, written for someone who did not hear the conversation. Keep every name, reference, product or SKU code, number and date exactly as the user said them: never guess, correct or expand them.",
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
        "Show a small, glanceable visual on screen next to your spoken answer (chart, comparison, timeline, key figures, diagram). Call it AFTER speaking. Use it when seeing helps: numbers, structure, options side by side. It appears a few seconds later and holds only what you put in the brief: it searches nothing and always makes a new visual. Never use it for a detailed page, a full list, a document or a change to an existing canvas: ask_precursor writes or updates those.",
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
    _fn(
        "answer_approval",
        "Give Precursor the user's answer to the approval it asked for (after you read the request out and the user said yes or no). Precursor then carries on.",
        {
            "approve": {
                "type": "boolean",
                "description": "True if the user agrees, false if they refuse.",
            },
            "note": {
                "type": "string",
                "description": "What the user added (a change to make, why they refuse); empty otherwise.",
            },
        },
        ["approve"],
    ),
    _fn(
        "manage_preloads",
        "Change what is read ahead each time a session opens (agenda, mails, Teams, tasks, files, or anything the user names, read with a read-only tool), so it is answered at once. Ask the user to confirm before adding or removing.",
        {
            "action": {"type": "string", "enum": ["list", "add", "remove"]},
            "request": {
                "type": "string",
                "description": "What to read or stop reading, in the user's words (empty for list).",
            },
        },
        ["action"],
    ),
]
