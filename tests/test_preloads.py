from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest

from precursor import plugin_api
from precursor_jarvis import prefetch, preload_drafts, tools
from precursor_jarvis.config import Preload, default_preloads, valid_preloads
from precursor_jarvis.prefetch import ReadStat, clip, compose, due
from precursor_jarvis.preload_sources import (
    format_chats,
    format_files,
    format_tasks,
    next_meeting_in,
)


def wrap(*values: dict[str, Any]) -> str:
    return json.dumps({"results": [{"data": {"value": list(values)}}]})


TODAY = date(2026, 12, 16)


def test_teams_chats_say_when_where_who_and_what() -> None:
    chat = {
        "topic": "Projet Atlas",
        "lastMessagePreview": {
            "createdDateTime": "2026-12-16T08:30:00Z",
            "from": {"user": {"displayName": "Alex"}},
            "body": {"content": "<p>On décale&nbsp;à jeudi</p>"},
        },
    }
    text = format_chats(wrap(chat, {"topic": "vide"}), TODAY)
    assert text.startswith("Derniers messages Teams :")
    assert "Projet Atlas, Alex : On décale à jeudi" in text
    assert text.count("\n- ") == 1


def test_tasks_flag_late_ones_and_can_keep_only_the_due() -> None:
    tasks = wrap(
        {"title": "Relire le devis", "dueDateTime": "2026-12-15T08:00:00Z", "percentComplete": 50},
        {"title": "Plus tard", "dueDateTime": "2026-12-20T08:00:00Z"},
        {"title": "Sans date"},
        {"title": "Fini", "percentComplete": 100},
    )
    every = format_tasks(tasks, TODAY)
    assert "Relire le devis (échéance 15/12, en retard)" in every and "Sans date" in every
    assert "Fini" not in every
    due_only = format_tasks(tasks, TODAY, due_only=True)
    assert "Relire le devis" in due_only and "Plus tard" not in due_only


def test_files_say_what_was_used_or_shared_and_when() -> None:
    used = {
        "resourceVisualization": {"title": "Plan", "type": "Word"},
        "lastUsed": {"lastAccessedDateTime": "2026-12-14T10:00:00Z"},
    }
    text = format_files(wrap(used, {"resourceVisualization": {}}), TODAY)
    assert text.startswith("Fichiers utilisés récemment :")
    assert "- Plan (Word), ouvert 14/12" in text
    shared = {
        "resourceVisualization": {"title": "Budget"},
        "lastShared": {
            "sharedDateTime": "2026-12-15T10:00:00Z",
            "sharedBy": {"displayName": "Sam"},
        },
    }
    assert "- Budget, partagé par Sam 15/12" in format_files(wrap(shared), TODAY, shared=True)


def test_next_meeting_skips_cancelled_free_and_past_events() -> None:
    now = datetime(2026, 12, 16, 9, 0, tzinfo=UTC)
    events = wrap(
        {"start": {"dateTime": "2026-12-16T08:00:00", "timeZone": "UTC"}},
        {"start": {"dateTime": "2026-12-16T09:20:00", "timeZone": "UTC"}, "isCancelled": True},
        {"start": {"dateTime": "2026-12-16T09:30:00", "timeZone": "UTC"}, "showAs": "free"},
        {"start": {"dateTime": "2026-12-16T09:45:00", "timeZone": "UTC"}},
    )
    assert next_meeting_in(events, now) == timedelta(minutes=45)
    assert next_meeting_in(wrap(), now) is None


def test_reads_are_due_by_when() -> None:
    morning = datetime(2026, 12, 16, 9, 0).astimezone()
    afternoon = morning.replace(hour=15)
    read = Preload(id="x", kind="agenda", when="morning")
    assert due(read, morning, None) and not due(read, afternoon, None)
    soon = Preload(id="y", kind="files", when="meeting")
    assert due(soon, afternoon, timedelta(minutes=20))
    assert not due(soon, afternoon, timedelta(hours=3)) and not due(soon, afternoon, None)
    assert not due(Preload(id="z", kind="mails", enabled=False), morning, None)


def test_compose_keeps_the_order_and_cuts_past_the_budget() -> None:
    stats = {k: ReadStat() for k in "abc"}
    text = compose(
        [("a", "un deux trois"), ("b", "quatre cinq six sept"), ("c", "huit")], stats, budget=5
    )
    assert text == "un deux trois\nquatre cinq […]"
    assert (stats["a"].cut, stats["b"].cut, stats["c"].cut) == (False, True, True)
    assert clip("a b c", 10) == "a b c"


def test_a_bad_stored_read_is_dropped_not_the_others() -> None:
    kept = valid_preloads([{"id": "agenda", "kind": "agenda"}, {"id": "", "kind": "nope"}, "x"])
    assert [p.id for p in kept or []] == ["agenda"]
    assert valid_preloads(None) is None
    assert [p.id for p in default_preloads()] == ["agenda", "mails", "teams", "tasks", "files"]


async def test_briefing_reads_the_chosen_kinds_and_records_each(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fetch(_chat_id: int | None, path: str) -> Any:
        if path.startswith("/me/mailFolders"):
            raise RuntimeError("signed out")
        return wrap()

    monkeypatch.setattr(prefetch, "_fetch", fetch)
    briefing = prefetch.Briefing(where=1)
    reads = [Preload(id="agenda", kind="agenda", scope="today"), Preload(id="mails", kind="mails")]
    text = await briefing.load(preloads=reads)
    assert "rien de prévu" in text
    assert briefing.stats["agenda"].words > 0 and briefing.stats["agenda"].error is None
    assert briefing.stats["mails"].error == "signed out"


def test_parse_json_takes_a_fenced_answer_and_refuses_prose() -> None:
    assert preload_drafts.parse_json('```json\n{"a": 1}\n```') == {"a": 1}
    with pytest.raises(preload_drafts.DraftError):
        preload_drafts.parse_json("Voici l'appel")


def _tool(name: str, read_only: bool) -> Any:
    return SimpleNamespace(name=name, description=f"{name}.", read_only=read_only, input_schema={})


async def test_a_draft_is_a_read_only_call_tried_once(monkeypatch: pytest.MonkeyPatch) -> None:
    async def servers(_s: Any) -> list[Any]:
        return [
            SimpleNamespace(name="github", tools=[_tool("search_prs", True), _tool("merge", False)])
        ]

    answers = iter(
        [
            '{"server": "github", "tool": "merge", "arguments": {}}',
            '{"server": "github", "tool": "search_prs", "arguments": {"q": "review"}, "label": "PR à relire"}',
        ]
    )

    async def generate(_s: Any, **_kw: Any) -> str:
        return next(answers)

    async def chats(_s: Any, _owner: str) -> list[Any]:
        return [SimpleNamespace(chat=SimpleNamespace(id=7))]

    async def call(_s: Any, chat_id: int, server: str, tool: str, args: Any, timeout: int) -> str:
        assert (chat_id, server, tool, args) == (7, "github", "search_prs", {"q": "review"})
        return "PR 1\nPR 2"

    monkeypatch.setattr(preload_drafts, "tool_servers", servers)
    monkeypatch.setattr(preload_drafts, "generate_text", generate)
    monkeypatch.setattr(preload_drafts, "owned_chats", chats)
    monkeypatch.setattr(preload_drafts, "call_tool", call)
    with pytest.raises(preload_drafts.DraftError, match="modifie"):
        await preload_drafts.draft(None, "fusionne la PR")  # type: ignore[arg-type]
    found = await preload_drafts.draft(None, "les PR à relire")  # type: ignore[arg-type]
    assert (found.label, found.error, found.preview) == (
        "PR à relire",
        None,
        "PR à relire :\nPR 1 PR 2",
    )


async def test_voice_turns_a_known_read_on_or_off_without_a_model() -> None:
    current = default_preloads()
    said = await tools._change_preloads("add", "lis aussi mes messages Teams", current)
    assert said == "Je lirai à l'avance : Messages Teams." and current[2].enabled
    said = await tools._change_preloads("remove", "arrête de lire mes mails", current)
    assert "Mails non lus" in said and not current[1].enabled
    said = await tools._change_preloads("remove", "la météo", current)
    assert said.startswith("Rien de lu")


def test_a_custom_read_keeps_one_lean_line_per_graph_item() -> None:
    answer = json.dumps(
        {
            "results": [
                {"data": {"value": [{"@odata.etag": "x", "id": "1", "subject": "Devis", "cc": []}]}}
            ]
        }
    )
    text = prefetch.custom_text(Preload(id="c", kind="custom", label="Envoyés"), answer)
    assert text == 'Envoyés :\n- {"subject": "Devis"}'
    assert prefetch.compact("  du   texte ") == "du texte"


async def test_the_old_barge_in_setting_becomes_the_headset_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from precursor_jarvis import config

    stored: dict[str, Any] = {"barge_in": True}

    async def read(_s: Any, _id: str) -> dict[str, Any]:
        return stored

    monkeypatch.setattr(config, "read_plugin_settings", read)
    assert (await config.load_settings(None)).listen_mode == "headset"  # type: ignore[arg-type]
    stored = {"barge_in": True, "listen_mode": "push_to_talk"}
    assert (await config.load_settings(None)).listen_mode == "push_to_talk"  # type: ignore[arg-type]
    stored = {}
    assert (await config.load_settings(None)).listen_mode == "speakers"  # type: ignore[arg-type]


async def test_one_setting_is_saved_without_touching_the_others(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from precursor_jarvis import config

    stored: dict[str, Any] = {"voice": "fr-FR-X", "listen_mode": "speakers"}

    async def read(_s: Any, _id: str) -> dict[str, Any]:
        return dict(stored)

    async def write(_s: Any, _id: str, values: dict[str, Any]) -> dict[str, Any]:
        stored.clear()
        stored.update(values)
        return values

    monkeypatch.setattr(config, "read_plugin_settings", read)
    monkeypatch.setattr(plugin_api, "write_plugin_settings", write, raising=False)
    await config.save_setting(None, "listen_mode", "headset")  # type: ignore[arg-type]
    assert stored == {"voice": "fr-FR-X", "listen_mode": "headset"}
    monkeypatch.delattr(plugin_api, "write_plugin_settings")
    with pytest.raises(config.SettingsReadOnly):
        await config.save_setting(None, "listen_mode", "speakers")  # type: ignore[arg-type]


async def test_a_delegation_cut_off_still_closes_its_card(monkeypatch: pytest.MonkeyPatch) -> None:
    import asyncio
    from types import SimpleNamespace as NS

    from precursor_jarvis import chat_voice

    told: list[dict[str, Any]] = []
    started = asyncio.Event()

    async def tell(event: dict[str, Any]) -> None:
        told.append(event)

    async def never(*_a: Any, **_k: Any) -> Any:
        started.set()
        await asyncio.Event().wait()

    monkeypatch.setattr(chat_voice, "ask_assistant", never)
    relay = NS(
        tell=tell,
        chat=NS(id=1, kind="chat", public_id="p"),
        model=None,
        tools=NS(spawn=lambda c: c.close()),
        user_speaking=False,
    )
    speaker = chat_voice.Speaker(relay, NS(host="h", headers={}), "v", "fr-FR")  # type: ignore[arg-type]
    await speaker.answer("la météo", chat_voice._Clock(), call_id="c1")
    await asyncio.wait_for(started.wait(), 5)
    await speaker.interrupt()
    done = [e for e in told if e.get("type") == "jarvis.tool"]
    assert done == [
        {
            "type": "jarvis.tool",
            "name": "ask_precursor",
            "call_id": "c1",
            "status": "done",
            "output": "Interrompu.",
        }
    ]
    await speaker.client.aclose()


def test_reads_follow_the_sessions_conversation_when_precursor_can(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from precursor_jarvis import compat

    topic = SimpleNamespace(kind="topic", id=9, public_id="t")
    chat = SimpleNamespace(kind="chat", id=4, public_id="c")
    monkeypatch.setattr(compat, "READS_IN_CONVERSATION", True)
    assert compat.reads_in(topic) is topic  # type: ignore[arg-type]
    monkeypatch.setattr(compat, "READS_IN_CONVERSATION", False)
    assert compat.reads_in(topic) is None and compat.reads_in(chat) == 4  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("stored", "used"),
    [
        ("gpt-realtime", "gpt-realtime-1.5"),
        ("gpt-realtime-2025-08-28-global", "gpt-realtime-1.5"),
        ("gpt-realtime-datazone", "gpt-realtime-1.5-datazone"),
        ("gpt-realtime-mini", "gpt-realtime-mini"),
        ("", "gpt-realtime-1.5"),
    ],
)
async def test_a_retired_realtime_model_moves_to_its_replacement(
    monkeypatch: pytest.MonkeyPatch, stored: str, used: str
) -> None:
    from precursor_jarvis import config

    async def read(_s: Any, _id: str) -> dict[str, Any]:
        return {"model": stored}

    monkeypatch.setattr(config, "read_plugin_settings", read)
    assert (await config.load_settings(None)).model == used  # type: ignore[arg-type]
