"""The functions Jarvis may call, run here in the backend, never in the browser."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from collections.abc import Callable, Coroutine
from dataclasses import asdict, dataclass, field
from typing import Any

from precursor.plugin_api import (
    ConversationRef,
    PluginConversationError,
    SessionLocal,
    ask_assistant,
    read_conversation,
    recent_conversations,
    search_hits,
    send_to_conversation,
    start_conversation,
)
from precursor_jarvis import canvas_reading, compat, prefetch
from precursor_jarvis.config import Preload, load_settings
from precursor_jarvis.kinds import DELEGATED as DELEGATED_KIND
from precursor_jarvis.preload_drafts import (
    DraftError,
    draft,
    label_of,
    matching,
    new_preload,
    save_preloads,
)
from precursor_jarvis.reference_tools import open_reference, read_live, show_canvas
from precursor_jarvis.tool_specs import TOOLS
from precursor_jarvis.visuals import Tell, draw

logger = logging.getLogger(__name__)

__all__ = ["TOOLS", "ToolContext", "ToolResult", "run_tool"]

# What the model reads back is bounded: it is read, not spoken, but long
# outputs slow the next answer down.
_MAX_CHARS = 6000
_FOOTNOTE = re.compile(r"\[\^\d+\]")
_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.IGNORECASE)

#: Tools that only change what the page shows: when the model already spoke
#: in the same response, they need no answer of their own.
DISPLAY_ONLY = frozenset({"show_visual", "suggest_followups"})


@dataclass
class ToolContext:
    """What a tool may touch: Jarvis's own chat, and the page."""

    chat: ConversationRef
    tell: Tell
    background: set[asyncio.Task[None]] = field(default_factory=set)
    #: Hybrid engine: hands a request to the session chat, which answers aloud
    #: itself (request, the tool call's id). None: ask_precursor waits for the reply.
    delegate: Callable[[str, str], Coroutine[Any, Any, None]] | None = None
    #: The tool call being run (set by the relay before each call).
    call_id: str = ""
    #: Answer the approvals waiting, then resume the turn (the relay's): what to
    #: tell the model, and whether the work answers aloud on its own.
    approve: Callable[[bool, str | None], Coroutine[Any, Any, tuple[str, bool]]] | None = None
    #: The model of delegated turns, for one turn at a time (#657).
    model: dict[str, object] | None = None
    #: A delegation stopped on an approval: what the model should say and do.
    approvals: Callable[[], Coroutine[Any, Any, str]] | None = None

    def spawn(self, work: Coroutine[Any, Any, None]) -> None:
        """Run `work` after the call returns, keeping a reference until it ends."""
        task = asyncio.create_task(work)
        self.background.add(task)
        task.add_done_callback(self.background.discard)


@dataclass
class ToolResult:
    """What goes back to the model, and what the page is told about."""

    output: str
    opened: ConversationRef | None = None
    #: The work goes on after the call returns and ends on its own (a delegation
    #: answered aloud): the model must not answer this result.
    quiet: bool = False


def conversation_id(value: Any) -> str | None:
    """A conversation's public id, from the id itself or a link that contains it."""
    found = _UUID.search(str(value or ""))
    return found.group(0).lower() if found else None


def _line(ref: ConversationRef) -> str:
    return f"- {ref.kind} « {ref.title} » (id {ref.public_id})"


async def run_tool(name: str, arguments: str, ctx: ToolContext) -> ToolResult:
    try:
        args: dict[str, Any] = json.loads(arguments or "{}")
    except json.JSONDecodeError:
        logger.warning("Jarvis tool %s: arguments are not JSON: %r", name, arguments[:500])
        return ToolResult("Arguments illisibles.")
    handler = _HANDLERS.get(name)
    if handler is None:
        return ToolResult(f"Outil inconnu : {name}.")
    return await handler(args, ctx)


async def _search(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    query = str(args.get("query", "")).strip()
    hits = await search_hits(query, limit=8)
    if not hits:
        return ToolResult("Rien trouvé dans Precursor pour cette recherche.")
    await ctx.tell({"type": "jarvis.sources", "query": query, "hits": [asdict(h) for h in hits]})
    text = "\n".join(
        f"- [{h.source_kind}] {h.title} (lien {h.url or 'aucun'}) : {_FOOTNOTE.sub('', h.excerpt)}"
        for h in hits
    )
    return ToolResult(text[:_MAX_CHARS])


async def _recent(_args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    async with SessionLocal() as session:
        refs = await recent_conversations(
            session, limit=10, exclude_chat_id=compat.chat_id_of(ctx.chat)
        )
    if not refs:
        return ToolResult("Aucune conversation récente.")
    return ToolResult("\n".join(_line(ref) for ref in refs))


async def _read(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    public_id = conversation_id(args.get("conversation"))
    if public_id is None:
        return ToolResult("Il faut l'id ou le lien de la conversation.")
    async with SessionLocal() as session:
        try:
            lines = await read_conversation(session, public_id, limit=16)
        except PluginConversationError as exc:
            return ToolResult(str(exc))
    if not lines:
        return ToolResult("Cette conversation est vide.")
    said = "\n".join(
        f"{'Utilisateur' if x.role == 'user' else 'Assistant'} : {x.content[:800]}" for x in lines
    )
    return ToolResult(said[-_MAX_CHARS:])


async def _start(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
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


async def _continue(args: dict[str, Any], _ctx: ToolContext) -> ToolResult:
    public_id = conversation_id(args.get("conversation"))
    message = str(args.get("message", "")).strip()
    if public_id is None or not message:
        return ToolResult("Il faut la conversation et le message à lui envoyer.")
    async with SessionLocal() as session:
        try:
            ref = await send_to_conversation(session, public_id, message)
        except PluginConversationError as exc:
            return ToolResult(f"Impossible d'envoyer : {exc}")
    return ToolResult(f"Message envoyé à {ref.kind} « {ref.title} », qui s'y met.", opened=ref)


_ASK_TIMEOUT = 150.0
#: Ends every request Jarvis hands to the assistant: it shapes the reply, and
#: the page uses it to show the request as a tool card, not as the user's line.
DELEGATED = "\n\n(Demande transmise par Jarvis, l'assistant vocal"
_FOR_VOICE = (
    DELEGATED + " : réponds de façon concise et factuelle, ta réponse sera résumée à l'oral."
    " Cette concision vaut pour ton message, sauf pour un texte à lire, traduire ou "
    "résumer : mets-le en entier dans ton message, c'est lui qui sera lu. Un canvas "
    "seulement si on le demande, ou pour une page, un tableau ou un document long : "
    "alors aussi complet que la demande l'exige, avec ses liens ; pour compléter un "
    "canvas existant, modifie-le plutôt que d'en créer un autre.)"
)


#: What the realtime model reads back when Precursor answers aloud itself.
ANSWERED_ALOUD = (
    "Precursor s'en occupe et répondra lui-même à voix haute dans un instant. Ne dis "
    "rien de plus maintenant, et ne répète pas sa réponse ensuite."
)


async def _ask(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    """A turn of Precursor's assistant in Jarvis's own chat, with the user's MCP servers."""
    request = str(args.get("request", "")).strip()
    if not request:
        return ToolResult("Il faut la demande à transmettre.")
    if ctx.delegate is not None:
        ctx.spawn(ctx.delegate(request, ctx.call_id))
        return ToolResult(ANSWERED_ALOUD, quiet=True)
    try:
        answer = await ask_assistant(
            compat.target(ctx.chat),
            request + _FOR_VOICE,
            timeout=_ASK_TIMEOUT,
            kind=DELEGATED_KIND,
            **compat.model_kw(ctx.model),
        )
    except PluginConversationError as exc:
        return ToolResult(f"Precursor n'a pas pu répondre : {exc}")
    if answer.awaiting_approval:
        if ctx.approvals is not None:
            return ToolResult(f"{answer.reply}\n{await ctx.approvals()}".strip())
        return ToolResult(
            "Une action attend l'approbation de l'utilisateur dans le chat Jarvis, "
            "dont le lien est affiché à l'écran.",
            opened=ctx.chat,
        )
    reply = _FOOTNOTE.sub("", answer.reply).strip()
    spoken = canvas_reading.without_fences(reply)[:_MAX_CHARS] or "Precursor n'a rien répondu."
    # A canvas is a file beside the reply: its words go along, or asked to read
    # it the voice model would have nothing to read and make a text up.
    words = await canvas_reading.canvas_words(reply, _MAX_CHARS - len(spoken))
    return ToolResult(f"{spoken}\n\n{words}".strip() if words else spoken)


async def _visual(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    title = str(args.get("title", "")).strip()[:80] or "Visuel"
    brief = str(args.get("brief", "")).strip()
    if not brief:
        return ToolResult("Il faut décrire le visuel.")
    ctx.spawn(draw(ctx.chat, uuid.uuid4().hex, title, brief, ctx.tell))
    return ToolResult(
        "Visuel en préparation, il s'affichera dans quelques secondes. Ne dis pas qu'il "
        "est prêt ni complet : dis que tu le prépares."
    )


async def _suggest(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    raw = args.get("suggestions")
    items = [str(s).strip()[:90] for s in raw if str(s).strip()] if isinstance(raw, list) else []
    if items:
        await ctx.tell({"type": "jarvis.suggestions", "items": items[:3]})
    return ToolResult("Affiché.")


async def _change_preloads(action: str, request: str, current: list[Preload]) -> str:
    """Turn a read on, add or remove one in ``current``; what to tell the user."""
    hit = matching(current, request)
    if action == "remove":
        if hit is None or not hit.enabled:
            return f"Rien de lu à l'avance ne correspond à « {request} »."
        if hit.kind == "custom":
            current.remove(hit)
        else:
            hit.enabled = False
        return f"Je ne lirai plus à l'avance : {label_of(hit)}."
    if hit is not None:
        if hit.enabled:
            return f"C'est déjà lu à l'avance : {label_of(hit)}."
        hit.enabled = True
        return f"Je lirai à l'avance : {label_of(hit)}."
    async with SessionLocal() as session:
        found = await draft(session, request)
    if found.error:
        raise DraftError(f"L'essai de cette lecture a échoué : {found.error}")
    current.append(new_preload(found))
    return (
        f"Je lirai à l'avance : {found.label} ({found.words} mots, lus en {found.seconds:.1f} s)."
    )


async def _preloads(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    action = str(args.get("action", "")).strip()
    request = str(args.get("request", "")).strip()
    async with SessionLocal() as session:
        current = list((await load_settings(session)).preloads)
    if action == "list" or not request:
        on = [label_of(p) for p in current if p.enabled]
        return ToolResult("Lu à l'avance : " + (", ".join(on) or "rien") + ".")
    if action not in ("add", "remove"):
        return ToolResult("Action inconnue : list, add ou remove.")
    try:
        said = await _change_preloads(action, request, current)
        async with SessionLocal() as session:
            await save_preloads(session, current)
    except DraftError as exc:
        return ToolResult(str(exc))
    ctx.spawn(_reread(current))
    return ToolResult(said)


async def _reread(preloads: list[Preload]) -> None:
    await prefetch.BRIEFING.load(preloads=preloads)


async def _answer_approval(args: dict[str, Any], ctx: ToolContext) -> ToolResult:
    """The user said yes or no to what Precursor asked their approval for."""
    if ctx.approve is None:
        return ToolResult("Rien n'attend de réponse ici.")
    note = str(args.get("note", "")).strip() or None
    text, quiet = await ctx.approve(bool(args.get("approve")), note)
    return ToolResult(text[:_MAX_CHARS], quiet=quiet)


_HANDLERS = {
    "search_precursor": _search,
    "recent_conversations": _recent,
    "read_conversation": _read,
    "open_conversation": open_reference,
    "show_canvas": show_canvas,
    "read_live_session": read_live,
    "ask_precursor": _ask,
    "start_conversation": _start,
    "continue_conversation": _continue,
    "show_visual": _visual,
    "suggest_followups": _suggest,
    "manage_preloads": _preloads,
    "answer_approval": _answer_approval,
}
