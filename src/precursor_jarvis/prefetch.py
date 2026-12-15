"""What Jarvis knows before it is asked: the user's agenda for today and tomorrow.

The agenda is the most frequent thing asked out loud, and asking it through a
model turn costs a tool round plus Microsoft 365 Copilot (``workiq.ask``, ~16 s).
Reading the calendar directly (``workiq.fetch`` on ``/me/calendarView``, ~2 s)
when a session opens, and keeping it a while, lets both engines answer from it
at once.

PROTOTYPE: calls the app's MCP client directly (not through ``plugin_api``).
"""

from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

logger = logging.getLogger(__name__)

SERVER = "workiq"
#: How long a fetched agenda is reused before it is read again.
TTL_SECONDS = 600
_FIELDS = "subject,start,end,isCancelled,location,showAs"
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


@dataclass
class Agenda:
    """The agenda of today and tomorrow, read once and kept ``TTL_SECONDS``."""

    text: str = ""
    read_at: float = 0.0
    _days: tuple[date, ...] = field(default_factory=tuple)

    @property
    def fresh(self) -> bool:
        return bool(self.text) and time.monotonic() - self.read_at < TTL_SECONDS

    async def load(self) -> str:
        if self.fresh:
            return self.text
        today = date.today()
        days = (today, today + timedelta(days=1))
        started = time.perf_counter()
        try:
            texts = [format_day(day, await _fetch(calendar_path(day))) for day in days]
        except Exception as exc:  # a server down, a sign-in needed: no agenda, no harm
            logger.info("Jarvis prefetch: no agenda (%s)", exc)
            return self.text
        self.text, self.read_at, self._days = "\n".join(texts), time.monotonic(), days
        logger.info("Jarvis prefetch: agenda read in %.2fs", time.perf_counter() - started)
        return self.text


async def _fetch(path: str) -> Any:
    # deferred: the MCP client pulls in most of the app
    from precursor.backend.services.mcp.client import get_mcp_client_manager
    from precursor.backend.services.turn_engine import format_tool_result

    manager = get_mcp_client_manager()
    async with manager.acquired([SERVER], advertise_cached=True) as active:
        result = await active.call_tool(SERVER, "fetch", {"entityUrls": [path]})
    return format_tool_result(result)


#: Shared by every session of this process.
AGENDA = Agenda()


async def warm_tools() -> None:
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
            enabled = [name for name, on in (await resolve_mcp_enabled(session)).items() if on]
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


def context_block(agenda: str) -> str:
    """The agenda as a block for a model's instructions or a turn's prompt."""
    if not agenda:
        return ""
    now = datetime.now().astimezone()
    return (
        f"Nous sommes {_DAYS[now.weekday()]} {now:%d/%m/%Y}, il est {now:%H:%M}.\n"
        "Agenda de l'utilisateur, déjà lu dans son calendrier (heure locale ; réponds "
        "directement à partir de lui pour aujourd'hui et demain, sans outil) :\n"
        f"{agenda}"
    )
