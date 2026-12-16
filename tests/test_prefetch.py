"""The agenda Jarvis reads ahead: paths and compact formatting."""

from __future__ import annotations

import json
from datetime import UTC, date, datetime

from precursor_jarvis.prefetch import context_block
from precursor_jarvis.preload_sources import calendar_path, format_day, format_mails


def _event(subject: str, start: str, end: str, **extra: object) -> dict[str, object]:
    return {
        "subject": subject,
        "start": {"dateTime": f"{start}.0000000", "timeZone": "UTC"},
        "end": {"dateTime": f"{end}.0000000", "timeZone": "UTC"},
        "location": {"displayName": "Microsoft Teams Meeting"},
        **extra,
    }


def _local(utc: str) -> str:
    return datetime.fromisoformat(utc).replace(tzinfo=UTC).astimezone().strftime("%H:%M")


def test_calendar_path_covers_one_local_day_in_utc() -> None:
    path = calendar_path(date(2026, 12, 16))
    assert path.startswith("/me/calendarView?startDateTime=")
    assert "$select=subject,start,end,isCancelled,location,showAs" in path
    assert "$orderby=start/dateTime" in path


def test_format_day_lists_events_in_local_time_with_their_state() -> None:
    payload = json.dumps(
        {
            "results": [
                {
                    "data": {
                        "value": [
                            _event("Café", "2026-12-16T07:45:00", "2026-12-16T08:00:00"),
                            _event(
                                "Point projet",
                                "2026-12-16T08:30:00",
                                "2026-12-16T09:00:00",
                                isCancelled=True,
                            ),
                            _event(
                                "Déjeuner",
                                "2026-12-16T11:00:00",
                                "2026-12-16T12:00:00",
                                showAs="free",
                                location={"displayName": "Cantine"},
                            ),
                        ]
                    }
                }
            ]
        }
    )
    text = format_day(date(2026, 12, 16), payload)
    lines = text.splitlines()
    assert lines[0] == "mercredi 16/12 :"
    assert lines[1] == f"- {_local('2026-12-16T07:45:00')}-{_local('2026-12-16T08:00:00')} Café"
    assert lines[2].endswith("Point projet (ANNULÉ)")
    assert lines[3].endswith("Déjeuner (libre, Cantine)")


def test_an_empty_or_unreadable_day_says_so() -> None:
    assert format_day(date(2026, 12, 19), {"results": [{"data": {"value": []}}]}).endswith(
        "- rien de prévu"
    )
    assert format_day(date(2026, 12, 19), "not json").endswith("- rien de prévu")


def test_context_block_is_empty_without_an_agenda() -> None:
    assert context_block("") == ""
    assert "Déjà lu à l'instant" in context_block("mardi 15/12 :\n- rien de prévu")


def test_format_mails_lists_unread_mails_with_a_preview() -> None:
    payload = {
        "results": [
            {
                "data": {
                    "value": [
                        {
                            "subject": "Devis RDWS",
                            "from": {"emailAddress": {"name": "Alex Martin", "address": "a@x.y"}},
                            "receivedDateTime": "2026-12-15T19:28:00Z",
                            "bodyPreview": "Bonjour,\r\nvoici le devis   révisé.",
                        },
                        {"subject": "", "from": {"emailAddress": {"address": "b@x.y"}}},
                    ]
                }
            }
        ]
    }
    lines = format_mails(payload, today=date(2026, 12, 15)).splitlines()
    assert lines[0] == "Mails non lus récents :"
    assert lines[1].endswith("de Alex Martin : « Devis RDWS » (Bonjour, voici le devis révisé.)")
    assert lines[2] == "-  de b@x.y : « (sans objet) »"
    assert format_mails({"results": []}).endswith("- aucun")
