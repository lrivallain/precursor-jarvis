"""What Jarvis knows before it is asked: the user's agenda for today and tomorrow.

The agenda is the most frequent thing asked out loud, and asking it through a
model turn costs a tool round plus Microsoft 365 Copilot (``workiq.ask``, ~16 s).
Reading the calendar directly (``workiq.fetch`` on ``/me/calendarView``, ~2 s)
when a session opens, and keeping it a while, lets both engines answer from it
at once.

The reads go through ``plugin_api.call_tool`` (#645): read-only, within the
session chat's approval rules.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx

from precursor.plugin_api import SessionLocal, call_tool
from precursor_jarvis import weather

logger = logging.getLogger(__name__)

SERVER = "workiq"
#: How long a fetched agenda is reused before it is read again.
TTL_SECONDS = 600
_FIELDS = "subject,start,end,isCancelled,location,showAs"
#: The most recent unread mails of the inbox.
MAIL_PATH = (
    "/me/mailFolders/inbox/messages?$filter=isRead eq false"
    "&$orderby=receivedDateTime desc&$top=8&$select=subject,from,receivedDateTime,bodyPreview"
)
_DAYS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")


def calendar_path(day: date) -> str:
    """The calendar view of one local day (times are read back in UTC)."""
    start = datetime(day.year, day.month, day.day).astimezone()
    end = start + timedelta(days=1)
    utc = "%Y-%m-%dT%H:%M:%S"
    return (
        f"/me/calendarView?startDateTime={start.astimezone(UTC).strftime(utc)}"
        f"&endDateTime={end.astimezone(UTC).strftime(utc)}"
        f"&$select={_FIELDS}&$orderby=start/dateTime&$top=40"
    )


def _local(value: dict[str, Any]) -> datetime | None:
    raw = str(value.get("dateTime") or "")[:19]
    try:
        moment = datetime.fromisoformat(raw)
    except ValueError:
        return None
    zone = str(value.get("timeZone") or "UTC")
    return moment.replace(tzinfo=UTC).astimezone() if zone.upper() == "UTC" else moment


def _events(payload: Any) -> list[dict[str, Any]]:
    """The events of a ``workiq.fetch`` answer, whatever its exact wrapping."""
    if isinstance(payload, str):
        try:
            payload = json.loads(payload)
        except ValueError:
            return []
    out: list[dict[str, Any]] = []
    for result in (payload or {}).get("results", []) if isinstance(payload, dict) else []:
        data = result.get("data") if isinstance(result, dict) else None
        if isinstance(data, dict):
            out.extend(e for e in data.get("value", []) if isinstance(e, dict))
    return out


def format_day(day: date, payload: Any) -> str:
    """One day of the agenda, one line per event, in local time."""
    label = f"{_DAYS[day.weekday()]} {day:%d/%m}"
    lines = []
    for event in _events(payload):
        start, end = _local(event.get("start") or {}), _local(event.get("end") or {})
        if start is None:
            continue
        span = (
            "toute la journée"
            if end and (end - start) >= timedelta(hours=23)
            else (f"{start:%H:%M}-{end:%H:%M}" if end else f"{start:%H:%M}")
        )
        notes = []
        if event.get("isCancelled"):
            notes.append("ANNULÉ")
        if event.get("showAs") in ("free", "oof"):
            notes.append("libre" if event["showAs"] == "free" else "absent")
        where = str((event.get("location") or {}).get("displayName") or "")
        if where and "teams" not in where.lower():
            notes.append(where)
        extra = f" ({', '.join(notes)})" if notes else ""
        lines.append(f"- {span} {str(event.get('subject') or '(sans titre)').strip()}{extra}")
    return f"{label} :\n" + ("\n".join(lines) if lines else "- rien de prévu")


def _received(value: str) -> datetime | None:
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (moment if moment.tzinfo else moment.replace(tzinfo=UTC)).astimezone()


def format_mails(payload: Any, today: date | None = None) -> str:
    """The unread mails, one line each: when, from whom, subject, a preview."""
    today = today or date.today()
    lines = []
    for mail in _events(payload):
        at = _received(str(mail.get("receivedDateTime") or ""))
        when = "" if at is None else (f"{at:%H:%M}" if at.date() == today else f"{at:%d/%m %H:%M}")
        sender = (mail.get("from") or {}).get("emailAddress") or {}
        who = str(sender.get("name") or sender.get("address") or "?")
        subject = str(mail.get("subject") or "(sans objet)").strip()
        preview = " ".join(str(mail.get("bodyPreview") or "").split())[:140]
        lines.append(f"- {when} de {who} : « {subject} »" + (f" ({preview})" if preview else ""))
    return "Mails non lus récents :\n" + ("\n".join(lines) if lines else "- aucun")


@dataclass
class Agenda:
    """The agenda of today and tomorrow, read once and kept ``TTL_SECONDS``."""

    text: str = ""
    read_at: float = 0.0
    #: The place whose weather is read too (empty: none).
    place: str = ""
    #: The session chat whose approval rules the reads follow (the last one given).
    chat_id: int | None = None
    _days: tuple[date, ...] = field(default_factory=tuple)

    @property
    def fresh(self) -> bool:
        return bool(self.text) and time.monotonic() - self.read_at < TTL_SECONDS

    async def load(self, place: str | None = None, chat_id: int | None = None) -> str:
        """Today's and tomorrow's agenda, the recent unread mails and the weather of
        ``place`` (the last one given when None), read at once for ``chat_id``."""
        self.chat_id = chat_id if chat_id is not None else self.chat_id
        if place is not None and place.strip() != self.place:
            self.place, self.read_at = place.strip(), 0.0
        if self.fresh:
            return self.text
        today = date.today()
        days = (today, today + timedelta(days=1))
        started = time.perf_counter()
        read = await asyncio.gather(
            *(_fetch(self.chat_id, calendar_path(day)) for day in days),
            _fetch(self.chat_id, MAIL_PATH),
            _weather(self.place),
            return_exceptions=True,
        )
        sections = [
            format_day(day, payload)
            for day, payload in zip(days, read[:2], strict=True)
            if not isinstance(payload, BaseException)
        ]
        if not isinstance(read[2], BaseException):
            sections.append(format_mails(read[2]))
        if isinstance(read[3], str) and read[3]:
            sections.append(read[3])
        failed = [str(r) for r in read if isinstance(r, BaseException)]
        if failed:  # a server down, a sign-in needed: less read ahead, no harm
            logger.info("Jarvis prefetch: some reads failed (%s)", "; ".join(failed)[:300])
        if not sections:
            return self.text
        self.text, self.read_at, self._days = "\n".join(sections), time.monotonic(), days
        logger.info("Jarvis prefetch: briefing read in %.2fs", time.perf_counter() - started)
        return self.text


async def _weather(place: str) -> str:
    if not place:
        return ""
    async with httpx.AsyncClient(timeout=8) as client:
        return await weather.read(client, place)


async def _fetch(chat_id: int | None, path: str) -> Any:
    if chat_id is None:
        raise ValueError("no session chat to read for")
    async with SessionLocal() as session:
        return await call_tool(
            session, chat_id, SERVER, "fetch", {"entityUrls": [path]}, timeout=10
        )


#: Shared by every session of this process.
AGENDA = Agenda()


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
        f"Nous sommes {_DAYS[now.weekday()]} {now:%d/%m/%Y}, il est {now:%H:%M}.\n"
        "Déjà lu à l'instant dans les outils de l'utilisateur (heure locale). Pour son "
        "agenda d'aujourd'hui et de demain, ses mails non lus récents et la météo "
        "indiquée, réponds "
        "directement à partir de ceci, sans outil ; au-delà (autres jours, mails lus, "
        "contenu complet), utilise les outils :\n"
        f"{briefing}"
    )
