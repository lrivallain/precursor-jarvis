"""What Jarvis knows before it is asked: the reads the user chose, made ahead.

The agenda and the unread mails are the most asked out loud, and asking them
through a model turn costs a tool round plus Microsoft 365 Copilot (``workiq.ask``,
~16 s). Reading them directly (``workiq.fetch``, ~1-2 s) when a session opens, and
keeping them a while, lets every engine answer from them at once. The user picks
the reads in the settings (``config.Preload``): built-in ones (``preload_sources``)
and their own, each a read-only tool call.

The reads go through ``plugin_api.call_tool`` (#645): read-only, within the
session chat's approval rules.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

from precursor.plugin_api import SessionLocal, call_tool
from precursor_jarvis.config import Preload
from precursor_jarvis.preload_sources import DAYS, SOURCES, calendar_path, items, next_meeting_in

logger = logging.getLogger(__name__)

SERVER = "workiq"
#: How long what was read is reused before it is read again.
TTL_SECONDS = 600
#: How many words of reads the realtime model's instructions take at most.
MAX_WORDS = 2500
#: A custom read's answer is cut at this many words.
CUSTOM_MAX_WORDS = 400
#: "Before a meeting": a read made when one starts within this delay.
MEETING_SOON = timedelta(minutes=60)


@dataclass
class ReadStat:
    """How the last read of one preload went, for the settings page."""

    words: int = 0
    seconds: float = 0.0
    error: str | None = None
    #: Cut because the reads before it filled ``MAX_WORDS``.
    cut: bool = False
    read_at: str = ""


def words(text: str) -> int:
    return len(text.split())


def clip(text: str, limit: int) -> str:
    parts = text.split(" ")
    if words(text) <= limit:
        return text
    kept, count = [], 0
    for part in parts:
        count += len(part.split())
        if count > limit:
            break
        kept.append(part)
    return " ".join(kept).rstrip() + " […]"


def due(preload: Preload, now: datetime, meeting_in: timedelta | None) -> bool:
    """Whether ``preload`` is read now, by its "when"."""
    if not preload.enabled:
        return False
    if preload.when == "morning":
        return now.hour < 12
    if preload.when == "meeting":
        return meeting_in is not None and meeting_in <= MEETING_SOON
    return True


def compose(
    sections: list[tuple[str, str]], stats: dict[str, ReadStat], budget: int = MAX_WORDS
) -> str:
    """The sections in order, within ``budget`` words: the last ones are cut."""
    kept, left = [], budget
    for key, text in sections:
        if not text:
            continue
        if left <= 0:
            stats[key].cut = True
            continue
        if words(text) > left:
            text, stats[key].cut = clip(text, left), True
        kept.append(text)
        left -= words(text)
    return "\n".join(kept)


def _lean(value: Any) -> Any:
    """``value`` without Graph's metadata and ids, which only cost words."""
    if isinstance(value, dict):
        return {
            k: _lean(v)
            for k, v in value.items()
            if not k.startswith("@")
            and k not in ("id", "etag", "changeKey")
            and v not in (None, "", [], {})
        }
    if isinstance(value, list):
        return [_lean(v) for v in value]
    return value


def compact(answer: Any) -> str:
    """A tool's answer as short lines: one per item of a Graph list, else as given."""
    text = answer if isinstance(answer, str) else json.dumps(answer, ensure_ascii=False)
    found = items(text)
    if not found:
        return " ".join(text.split())
    return "\n".join("- " + json.dumps(_lean(item), ensure_ascii=False) for item in found)


def custom_text(preload: Preload, answer: Any) -> str:
    return f"{preload.label or preload.tool} :\n{clip(compact(answer), CUSTOM_MAX_WORDS)}"


@dataclass
class Briefing:
    """The user's reads, made once and kept ``TTL_SECONDS``."""

    text: str = ""
    read_at: float = 0.0
    #: The session chat whose approval rules the reads follow (the last one given).
    #: Whose approval rules the reads follow: the session's topic or chat (a chat's
    #: id on an older Precursor); the last one given.
    where: Any = None
    preloads: list[Preload] = field(default_factory=list)
    stats: dict[str, ReadStat] = field(default_factory=dict)

    @property
    def fresh(self) -> bool:
        return bool(self.text) and time.monotonic() - self.read_at < TTL_SECONDS

    async def load(self, where: Any = None, preloads: list[Preload] | None = None) -> str:
        """What the reads give now (the last chat and reads given when None)."""
        self.where = where if where is not None else self.where
        if preloads is not None and preloads != self.preloads:
            self.preloads, self.read_at = list(preloads), 0.0
        if self.fresh:
            return self.text
        started = time.perf_counter()
        now = datetime.now().astimezone()
        meeting_in = await self._meeting_in(now)
        chosen = [p for p in self.preloads if due(p, now, meeting_in)]
        texts = await asyncio.gather(*(self._read(p, now.date()) for p in chosen))
        text = compose(list(zip([p.id for p in chosen], texts, strict=True)), self.stats)
        if not text:
            return self.text
        self.text, self.read_at = text, time.monotonic()
        logger.info("Jarvis prefetch: briefing read in %.2fs", time.perf_counter() - started)
        return self.text

    async def _meeting_in(self, now: datetime) -> timedelta | None:
        if not any(p.enabled and p.when == "meeting" for p in self.preloads):
            return None
        try:
            return next_meeting_in(await self.fetch(calendar_path(now.date())), now)
        except Exception:
            return None

    async def _read(self, preload: Preload, today: date) -> str:
        stat = self.stats[preload.id] = ReadStat(read_at=datetime.now().astimezone().isoformat())
        started = time.perf_counter()
        try:
            text = await read_one(preload, today, self.fetch, self.where)
        except Exception as exc:  # a server down, a sign-in needed: less read ahead, no harm
            stat.error = str(exc)[:300] or type(exc).__name__
            logger.info("Jarvis prefetch: %s not read (%s)", preload.id, stat.error)
            text = ""
        stat.seconds, stat.words = round(time.perf_counter() - started, 2), words(text)
        return text

    async def fetch(self, path: str) -> Any:
        return await _fetch(self.where, path)


async def read_one(preload: Preload, today: date, fetch: Any, where: Any) -> str:
    """One read's text: a built-in kind through ``fetch``, a custom one by its call."""
    if preload.kind == "custom":
        if where is None:
            raise ValueError("no session chat to read for")
        async with SessionLocal() as session:
            answer = await call_tool(
                session, where, preload.server, preload.tool, preload.arguments, timeout=15
            )
        return custom_text(preload, answer)
    source = SOURCES[preload.kind]
    scope = source.scopes.get(preload.scope) or source.scopes[source.default_scope]
    return await scope.read(fetch, today)


async def _fetch(where: Any, path: str) -> Any:
    if where is None:
        raise ValueError("no session chat to read for")
    async with SessionLocal() as session:
        return await call_tool(session, where, SERVER, "fetch", {"entityUrls": [path]}, timeout=10)


#: Shared by every session of this process.
BRIEFING = Briefing()


async def warm_tools(skip: frozenset[str] = frozenset()) -> None:
    """Connect the user's enabled tool servers now, so the session's first turn
    (a chat turn, or a delegation to Precursor) finds them ready instead of
    paying their cold start (tens of seconds after the app starts or idles)."""
    # deferred: the MCP client pulls in most of the app
    from precursor.backend.services.app_settings import resolve_mcp_enabled
    from precursor.backend.services.mcp.client import get_mcp_client_manager
    from precursor.plugin_api import SessionLocal

    started = time.perf_counter()
    try:
        async with SessionLocal() as session:
            enabled = [
                name
                for name, on in (await resolve_mcp_enabled(session)).items()
                if on and name not in skip
            ]
        async with get_mcp_client_manager().acquired(enabled, advertise_cached=True) as active:
            down = [name for name, _err in active.unavailable]
    except Exception as exc:
        logger.info("Jarvis prefetch: tool servers not warmed (%s)", exc)
        return
    logger.info(
        "Jarvis prefetch: %d tool servers warm in %.2fs%s",
        len(enabled) - len(down),
        time.perf_counter() - started,
        f" ({', '.join(down)} unavailable)" if down else "",
    )


def context_block(briefing: str) -> str:
    """What was read ahead, as a block for a model's instructions or a turn's prompt."""
    if not briefing:
        return ""
    now = datetime.now().astimezone()
    return (
        f"Nous sommes {DAYS[now.weekday()]} {now:%d/%m/%Y}, il est {now:%H:%M}.\n"
        "Déjà lu à l'instant dans les outils de l'utilisateur (heure locale). Pour ce "
        "qui figure ci-dessous, réponds directement à partir de ceci, sans outil ; "
        "au-delà (autres jours, contenu complet, autres sources), utilise les outils :\n"
        f"{briefing}"
    )
