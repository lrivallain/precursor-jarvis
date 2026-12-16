"""The reads Jarvis can make ahead, built in: what each reads and how it is said.

Each kind has options (which days, how many) and reads Microsoft Graph through
WorkIQ's ``fetch`` (a direct read, about a second, instead of a model turn).
A read turns the answers into short lines a voice model can answer from.
"""

from __future__ import annotations

import json
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

#: Reads one Graph path through WorkIQ's ``fetch``.
Fetch = Callable[[str], Awaitable[Any]]

_FIELDS = "subject,start,end,isCancelled,location,showAs"
#: The most recent unread mails of the inbox.
_MAIL_FIELDS = "subject,from,receivedDateTime,bodyPreview"


def mail_path(top: int, important: bool = False) -> str:
    # Graph refuses to sort a filter on importance ("InefficientFilter"): those
    # are sorted here instead (``format_mails``).
    if important:
        where, order = "isRead eq false and importance eq 'high'", ""
    else:
        where, order = "isRead eq false", "&$orderby=receivedDateTime desc"
    return (
        f"/me/mailFolders/inbox/messages?$filter={where}{order}&$top={top}&$select={_MAIL_FIELDS}"
    )


DAYS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")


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


def items(payload: Any) -> list[dict[str, Any]]:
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
    label = f"{DAYS[day.weekday()]} {day:%d/%m}"
    lines = []
    for event in items(payload):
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


def moment(value: str) -> datetime | None:
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (moment if moment.tzinfo else moment.replace(tzinfo=UTC)).astimezone()


def format_mails(payload: Any, today: date | None = None) -> str:
    """The unread mails, one line each: when, from whom, subject, a preview."""
    today = today or date.today()
    lines = []
    mails = sorted(items(payload), key=lambda m: str(m.get("receivedDateTime") or ""), reverse=True)
    for mail in mails:
        at = moment(str(mail.get("receivedDateTime") or ""))
        when = "" if at is None else (f"{at:%H:%M}" if at.date() == today else f"{at:%d/%m %H:%M}")
        sender = (mail.get("from") or {}).get("emailAddress") or {}
        who = str(sender.get("name") or sender.get("address") or "?")
        subject = str(mail.get("subject") or "(sans objet)").strip()
        preview = " ".join(str(mail.get("bodyPreview") or "").split())[:140]
        lines.append(f"- {when} de {who} : « {subject} »" + (f" ({preview})" if preview else ""))
    return "Mails non lus récents :\n" + ("\n".join(lines) if lines else "- aucun")


def _since(value: str, today: date) -> str:
    at = moment(value)
    if at is None:
        return ""
    return f"{at:%H:%M}" if at.date() == today else f"{at:%d/%m %H:%M}"


_TAGS = re.compile(r"<[^>]+>")


def _plain(html: str, limit: int = 140) -> str:
    return " ".join(_TAGS.sub(" ", html).replace("&nbsp;", " ").split())[:limit]


def format_chats(payload: Any, today: date | None = None) -> str:
    """The latest Teams conversations, one line each: when, where, who, what."""
    today = today or date.today()
    lines = []
    for chat in items(payload):
        last = chat.get("lastMessagePreview") or {}
        if not isinstance(last, dict) or not last:
            continue
        who = ((last.get("from") or {}).get("user") or {}).get("displayName") or "?"
        where = str(chat.get("topic") or "").strip()
        text = _plain(str((last.get("body") or {}).get("content") or ""))
        when = _since(str(last.get("createdDateTime") or ""), today)
        lines.append(f"- {when} {where + ', ' if where else ''}{who} : {text}".replace("  ", " "))
    return "Derniers messages Teams :\n" + ("\n".join(lines) if lines else "- aucun")


def _due(task: dict[str, Any]) -> datetime | None:
    raw = task.get("dueDateTime")
    if isinstance(raw, dict):  # To Do: {"dateTime": ..., "timeZone": "UTC"}
        raw = str(raw.get("dateTime") or "") + "Z"
    return moment(str(raw or "")) if raw else None


def format_tasks(payload: Any, today: date | None = None, due_only: bool = False) -> str:
    """The open Planner tasks, with their due dates (only the due ones if asked)."""
    today = today or date.today()
    lines = []
    for task in items(payload):
        if task.get("percentComplete") == 100 or task.get("completedDateTime"):
            continue
        due = _due(task)
        if due_only and (due is None or due.date() > today):
            continue
        late = due is not None and due.date() < today
        when = "" if due is None else f" (échéance {due:%d/%m}{', en retard' if late else ''})"
        lines.append(f"- {str(task.get('title') or '(sans titre)').strip()}{when}")
    title = "Tâches en retard ou du jour" if due_only else "Tâches à faire"
    return f"{title} :\n" + ("\n".join(lines) if lines else "- aucune")


def format_files(payload: Any, today: date | None = None, shared: bool = False) -> str:
    """Files used or shared lately (Graph insights), one line each: name, kind, when."""
    today = today or date.today()
    lines = []
    for item in items(payload):
        seen = item.get("resourceVisualization") or {}
        name = str(seen.get("title") or "").strip()
        if not name:
            continue
        kind = f" ({seen['type']})" if seen.get("type") else ""
        if shared:
            last = item.get("lastShared") or {}
            who = ((last.get("sharedBy") or {}).get("displayName")) or ""
            when = _since(str(last.get("sharedDateTime") or ""), today)
            note = f" partagé{' par ' + who if who else ''}{' ' + when if when else ''}"
        else:
            when = _since(
                str((item.get("lastUsed") or {}).get("lastAccessedDateTime") or ""), today
            )
            note = f" ouvert {when}" if when else ""
        lines.append(f"- {name}{kind}{',' + note if note else ''}")
    title = "Fichiers partagés avec l'utilisateur" if shared else "Fichiers utilisés récemment"
    return f"{title} :\n" + ("\n".join(lines) if lines else "- aucun")


@dataclass(frozen=True)
class Scope:
    label: str
    read: Callable[[Fetch, date], Awaitable[str]]


@dataclass(frozen=True)
class Source:
    label: str
    scopes: dict[str, Scope]

    @property
    def default_scope(self) -> str:
        return next(iter(self.scopes))


def _days(count: int) -> Callable[[Fetch, date], Awaitable[str]]:
    async def read(fetch: Fetch, today: date) -> str:
        days = [today + timedelta(days=n) for n in range(count)]
        answers = [await fetch(calendar_path(day)) for day in days]
        return "\n".join(format_day(day, a) for day, a in zip(days, answers, strict=True))

    return read


def _mails(top: int, important: bool = False) -> Callable[[Fetch, date], Awaitable[str]]:
    async def read(fetch: Fetch, today: date) -> str:
        text = format_mails(await fetch(mail_path(top, important)), today)
        return (
            text.replace("Mails non lus récents", "Mails importants non lus") if important else text
        )

    return read


def _chats(top: int) -> Callable[[Fetch, date], Awaitable[str]]:
    async def read(fetch: Fetch, today: date) -> str:
        path = (
            "/me/chats?$expand=lastMessagePreview"
            f"&$orderby=lastMessagePreview/createdDateTime desc&$top={top}"
        )
        return format_chats(await fetch(path), today)

    return read


def _tasks(due_only: bool) -> Callable[[Fetch, date], Awaitable[str]]:
    async def read(fetch: Fetch, today: date) -> str:
        # Planner: WorkIQ's policy refuses To Do (/me/todo).
        return format_tasks(await fetch("/me/planner/tasks?$top=50"), today, due_only)

    return read


def _files(shared: bool) -> Callable[[Fetch, date], Awaitable[str]]:
    async def read(fetch: Fetch, today: date) -> str:
        path = "/me/insights/shared?$top=10" if shared else "/me/insights/used?$top=10"
        return format_files(await fetch(path), today, shared)

    return read


SOURCES: dict[str, Source] = {
    "agenda": Source(
        "Agenda",
        {
            "today_tomorrow": Scope("Aujourd'hui et demain", _days(2)),
            "today": Scope("Aujourd'hui", _days(1)),
            "week": Scope("Les 7 prochains jours", _days(7)),
        },
    ),
    "mails": Source(
        "Mails non lus",
        {
            "last10": Scope("Les 10 derniers", _mails(10)),
            "important": Scope("Importants seulement", _mails(10, important=True)),
            "last25": Scope("Les 25 derniers", _mails(25)),
        },
    ),
    "teams": Source(
        "Messages Teams",
        {
            "recent10": Scope("Les 10 dernières conversations", _chats(10)),
            "recent20": Scope("Les 20 dernières conversations", _chats(20)),
        },
    ),
    "tasks": Source(
        "Tâches",
        {
            "open": Scope("À faire", _tasks(due_only=False)),
            "due": Scope("En retard et du jour", _tasks(due_only=True)),
        },
    ),
    "files": Source(
        "Fichiers",
        {
            "recent10": Scope("Utilisés récemment", _files(shared=False)),
            "shared": Scope("Partagés avec moi", _files(shared=True)),
        },
    ),
}


def next_meeting_in(payload: Any, now: datetime) -> timedelta | None:
    """How long until the next meeting of a calendar answer starts (None: none left)."""
    starts = [
        start
        for event in items(payload)
        if not event.get("isCancelled")
        and event.get("showAs") not in ("free", "oof")
        and (start := _local(event.get("start") or {})) is not None
        and start >= now
    ]
    return min(starts) - now if starts else None
