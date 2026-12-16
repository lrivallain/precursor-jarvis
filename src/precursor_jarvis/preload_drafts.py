"""The user's own reads: a request in words becomes a read-only tool call.

The chat model picks the call once, from the read-only tools of the user's
servers (their arguments included); every session then replays the call with
``call_tool``, with no model in the way. Suggestions come from what the user
often asks out loud; a voice command adds or removes a read.
"""

from __future__ import annotations

import json
import re
import time
import uuid
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from precursor import plugin_api
from precursor.plugin_api import (
    call_tool,
    generate_text,
    owned_chats,
    read_plugin_settings,
    recent_chat_messages,
    tool_servers,
)
from precursor_jarvis.config import PLUGIN_ID, Preload, load_settings
from precursor_jarvis.kinds import DELEGATED
from precursor_jarvis.prefetch import custom_text, words
from precursor_jarvis.preload_sources import SOURCES

#: A tool's arguments are described to the model in at most this many characters.
_SCHEMA_CHARS = 700
_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$")

_DRAFT_SYSTEM = """\
Tu transformes une demande de lecture en UN appel d'outil en lecture seule, choisi \
dans la liste donnée, dont le résultat sera lu à l'avance et donné à un assistant vocal.
Réponds uniquement par un objet JSON :
{"server": "...", "tool": "...", "arguments": {...}, "label": "la demande en quelques mots"}
Pour Microsoft 365 (mails, agenda, Teams, fichiers, contacts, tâches), préfère \
workiq.fetch avec "entityUrls": ["/me/..."] : une URL Microsoft Graph relative, avec \
$select et $top courts. Si aucun outil ne convient : {"error": "pourquoi, en une phrase"}."""

_SUGGEST_SYSTEM = """\
Voici des demandes faites à voix haute à un assistant. Repère au plus 3 informations \
demandées plusieurs fois, qui pourraient être lues à l'avance (une lecture, pas une \
action). Ignore celles déjà lues ou refusées, données ensuite.
Réponds uniquement par un tableau JSON :
[{"request": "la lecture, formulée comme une demande courte", "count": 3, "why": "en une phrase"}]
Tableau vide s'il n'y a rien de récurrent."""


class DraftError(Exception):
    """Why a request couldn't become a read, in words for the user."""


@dataclass
class Draft:
    label: str
    server: str
    tool: str
    arguments: dict[str, Any] = field(default_factory=dict)
    preview: str = ""
    words: int = 0
    seconds: float = 0.0
    error: str | None = None


def parse_json(text: str) -> Any:
    """The model's answer as JSON, without a code fence around it."""
    try:
        return json.loads(_FENCE.sub("", text.strip()))
    except ValueError as exc:
        raise DraftError("La réponse du modèle n'a pas pu être lue.") from exc


async def read_only_tools(session: AsyncSession) -> dict[tuple[str, str], Any]:
    found = {
        (server.name, tool.name): tool
        for server in await tool_servers(session)
        for tool in server.tools
        if getattr(tool, "read_only", False)
    }
    if not found:
        raise DraftError(
            "Aucun outil en lecture seule n'est connu : activez un serveur d'outils "
            "(ou mettez Precursor à jour)."
        )
    return found


def catalogue(tools: dict[tuple[str, str], Any]) -> str:
    lines = []
    for (server, name), tool in sorted(tools.items()):
        schema = json.dumps(getattr(tool, "input_schema", {}) or {}, ensure_ascii=False)
        lines.append(
            f"- {server}.{name} : {tool.description} | arguments : {schema[:_SCHEMA_CHARS]}"
        )
    return "\n".join(lines)


async def latest_chat_id(session: AsyncSession) -> int:
    """The chat whose approval rules a read made from the settings follows."""
    chats = await owned_chats(session, PLUGIN_ID)
    if not chats:
        raise DraftError("Ouvrez une session vocale une première fois.")
    return chats[0].chat.id


async def draft(session: AsyncSession, request: str) -> Draft:
    """``request`` as a read-only call, tried once: its answer, size and time."""
    request = request.strip()
    if not request:
        raise DraftError("Dites ce qu'il faut lire.")
    tools = await read_only_tools(session)
    answer = parse_json(
        await generate_text(
            session,
            system=_DRAFT_SYSTEM,
            prompt=f"Nous sommes le {date.today():%d/%m/%Y}.\nDemande : {request}\n\n"
            f"Outils :\n{catalogue(tools)}",
            usage_source="jarvis",
        )
    )
    if not isinstance(answer, dict):
        raise DraftError("La réponse du modèle n'a pas pu être lue.")
    if answer.get("error"):
        raise DraftError(str(answer["error"])[:300])
    server, tool = str(answer.get("server") or ""), str(answer.get("tool") or "")
    if (server, tool) not in tools:
        raise DraftError(f"Le modèle a choisi un outil inconnu ou qui modifie : {server}.{tool}.")
    raw = answer.get("arguments")
    arguments: dict[str, Any] = raw if isinstance(raw, dict) else {}
    found = Draft(str(answer.get("label") or request)[:200], server, tool, arguments)
    return await attempt(session, found)


async def attempt(session: AsyncSession, found: Draft) -> Draft:
    """Run the draft's call once, as a session would."""
    chat_id = await latest_chat_id(session)
    preload = Preload(id="try", kind="custom", label=found.label, server=found.server,
                      tool=found.tool, arguments=found.arguments)  # fmt: skip
    started = time.perf_counter()
    try:
        text = custom_text(
            preload,
            await call_tool(
                session, chat_id, found.server, found.tool, found.arguments, timeout=20
            ),
        )
    except Exception as exc:
        found.error = str(exc)[:300] or type(exc).__name__
        text = ""
    found.seconds = round(time.perf_counter() - started, 2)
    found.preview, found.words = text, words(text)
    return found


def new_preload(found: Draft) -> Preload:
    return Preload(id=f"c-{uuid.uuid4().hex[:8]}", kind="custom", label=found.label,
                   server=found.server, tool=found.tool, arguments=found.arguments)  # fmt: skip


def label_of(preload: Preload) -> str:
    if preload.kind == "custom":
        return preload.label or f"{preload.server}.{preload.tool}"
    return SOURCES[preload.kind].label


@dataclass
class Suggestion:
    request: str
    count: int
    why: str


_suggested: dict[str, list[Suggestion]] = {}


async def delegated_requests(session: AsyncSession, chats: int = 15) -> list[str]:
    """What the user had Jarvis ask Precursor lately, newest sessions first."""
    found: list[str] = []
    for item in (await owned_chats(session, PLUGIN_ID))[:chats]:
        lines = await recent_chat_messages(session, item.chat.id, limit=60)
        found.extend(line.content.strip()[:200] for line in lines if line.kind == DELEGATED)
    return found[:80]


async def suggestions(session: AsyncSession) -> list[Suggestion]:
    """Reads worth making ahead, from requests that come back (once a day)."""
    settings = await load_settings(session)
    asked = await delegated_requests(session)
    if len(asked) < 3:
        return []
    known = [label_of(p) for p in settings.preloads if p.enabled]
    key = json.dumps([date.today().isoformat(), asked, known, settings.dismissed_suggestions])
    if key in _suggested:
        return _suggested[key]
    answer = parse_json(
        await generate_text(
            session,
            system=_SUGGEST_SYSTEM,
            prompt="Demandes :\n" + "\n".join(f"- {a}" for a in asked)
            + "\n\nDéjà lues : " + ", ".join(known)
            + "\nRefusées : " + ", ".join(settings.dismissed_suggestions),
            usage_source="jarvis",
        )
    )  # fmt: skip
    found = [
        Suggestion(
            str(s.get("request") or "")[:200],
            int(s.get("count") or 0),
            str(s.get("why") or "")[:200],
        )
        for s in (answer if isinstance(answer, list) else [])
        if isinstance(s, dict) and s.get("request")
    ][:3]
    _suggested.clear()
    _suggested[key] = found
    return found


async def save_preloads(session: AsyncSession, preloads: list[Preload]) -> None:
    write = getattr(plugin_api, "write_plugin_settings", None)
    if write is None:
        raise DraftError("Cette version de Precursor ne permet pas de changer les lectures ainsi.")
    raw = await read_plugin_settings(session, PLUGIN_ID)
    await write(session, PLUGIN_ID, {**raw, "preloads": [p.model_dump() for p in preloads]})


def _norm(text: str) -> set[str]:
    return {w for w in re.findall(r"\w+", text.casefold()) if len(w) > 2}


def matching(preloads: list[Preload], request: str) -> Preload | None:
    """The read ``request`` names best (shared words with its label), if any."""
    wanted = _norm(request)
    scored = [(len(wanted & _norm(label_of(p))), p) for p in preloads]
    best = max(scored, key=lambda item: item[0], default=(0, None))
    return best[1] if best[0] > 0 else None
