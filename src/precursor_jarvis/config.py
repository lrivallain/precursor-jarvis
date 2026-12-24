"""Jarvis's settings: the plugin's own blob, with defaults for every field."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError, model_validator
from sqlalchemy.ext.asyncio import AsyncSession

from precursor import plugin_api
from precursor.plugin_api import read_plugin_settings
from precursor_jarvis.wakeword import WAKE_WORDS

#: The entry point's name, so also the section id (the `/jarvis` route), the
#: settings page id and the settings namespace. Must match `web/src/index.tsx`.
PLUGIN_ID = "jarvis"

#: Voice Live API version the session config is written against.
API_VERSION = "2026-04-10"

DEFAULT_MODEL = "gpt-realtime-1.5"
#: Voice Live's realtime models the settings offer, with their names.
REALTIME_MODELS = (
    ("gpt-realtime-1.5", "GPT Realtime 1.5"),
    ("gpt-realtime-mini", "GPT Realtime mini"),
    ("microsoft-realtime-flash-1", "Microsoft Realtime Flash 1"),
    ("azure-realtime", "Azure Realtime"),
)
DEFAULT_VOICE = "fr-FR-Vivienne:DragonHDLatestNeural"
#: Models Voice Live retires, and what replaces them. gpt-realtime (2025-08-28)
#: goes on 2 March 2027 (Azure advisory JR0_-SG0): Voice Live would then switch
#: these sessions to gpt-realtime-1.5 by itself; asking for it now moves them
#: when the plugin is updated instead.
RETIRED_MODELS = {
    "gpt-realtime": "gpt-realtime-1.5",
    "gpt-realtime-2025-08-28": "gpt-realtime-1.5",
    "gpt-realtime-global": "gpt-realtime-1.5",
    "gpt-realtime-2025-08-28-global": "gpt-realtime-1.5",
    "gpt-realtime-datazone": "gpt-realtime-1.5-datazone",
}


ListenMode = Literal["headset", "speakers", "push_to_talk"]
WakeWordKey = Literal["", "hey_jarvis", "alexa", "hey_mycroft", "hey_rhasspy"]
PreloadKind = Literal["agenda", "mails", "teams", "tasks", "files", "custom"]
#: When a read is made: every session, mornings only, or when a meeting is near.
PreloadWhen = Literal["open", "morning", "meeting"]


class Preload(BaseModel):
    """One read made ahead (see ``preload_sources`` for the built-in kinds)."""

    id: str = Field(min_length=1, max_length=40)
    kind: PreloadKind
    enabled: bool = True
    #: The built-in kind's option (which days, how many); unused by custom reads.
    scope: str = ""
    when: PreloadWhen = "open"
    #: A custom read: what the user asked for, and the read-only call it became.
    label: str = Field(default="", max_length=200)
    server: str = ""
    tool: str = ""
    arguments: dict[str, Any] = Field(default_factory=dict)


def default_preloads() -> list[Preload]:
    return [
        Preload(id="agenda", kind="agenda", scope="today_tomorrow"),
        Preload(id="mails", kind="mails", scope="last10"),
        Preload(id="teams", kind="teams", scope="recent10", enabled=False),
        Preload(id="tasks", kind="tasks", scope="open", enabled=False),
        Preload(id="files", kind="files", scope="recent10", enabled=False),
    ]


class JarvisSettings(BaseModel):
    """What the settings page edits. Unknown or invalid values fall back to defaults."""

    model: str = DEFAULT_MODEL
    voice: str = DEFAULT_VOICE
    #: BCP-47 language of the user's speech; empty uses the app's Speech language.
    language: str = ""
    #: Silence that ends the user's turn. Lower answers faster, higher cuts less.
    silence_ms: int = Field(default=500, ge=200, le=2000)
    #: How the microphone listens. "headset": always, the voice cuts the
    #: assistant off. "speakers": shut while the assistant is heard (no echo
    #: filter keeps its own voice out reliably on speakers); Space or the orb
    #: cut it off. "push_to_talk": only while Space or the orb is held.
    listen_mode: ListenMode = "speakers"
    #: Appended to Jarvis's own instructions.
    extra_instructions: str = ""
    #: Who answers: Voice Live's realtime model (fast, delegates to Precursor for
    #: tools and speaks its reply), hybrid (the realtime model up front, the
    #: session chat answering delegations aloud itself), or the session chat's
    #: own model for everything, read out by Jarvis (PROTOTYPES).
    engine: Literal["realtime", "hybrid", "chat"] = "realtime"
    #: The model of the session chat's turns, "provider/model[/effort]" (empty:
    #: the app's default). A fast one keeps spoken answers quick.
    chat_model: str = ""
    #: Tool servers the voice turns leave out, comma-separated: heavy ones a
    #: spoken request rarely needs, which a turn would otherwise wait for.
    voice_skip_servers: str = "playwright,playwright-pinned,cmd-runner,drawio,kanban.board"
    #: What the assistant is called (the plugin stays "Jarvis").
    assistant_name: str = Field(default="Jarvis", min_length=1, max_length=40)
    #: Say this word to start a session (or resume a paused one) without a click,
    #: heard in the page only (``wakeword``). A pretrained model exists for a few
    #: words only, and the word names the assistant: it overrides
    #: ``assistant_name``. Empty: off.
    wake_word: WakeWordKey = ""
    #: What the assistant says when the wake word wakes it. Empty: a word or
    #: two of its own ("Oui ?").
    greeting: str = Field(default="", max_length=200)
    #: Short tones when it wakes, listens, pauses and ends a session.
    tones: bool = True
    #: What is read ahead when a session opens, in order of priority.
    preloads: list[Preload] = Field(default_factory=default_preloads)
    #: Suggested reads the user turned down, by their request.
    dismissed_suggestions: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _named_by_wake_word(self) -> JarvisSettings:
        if self.wake_word:
            self.assistant_name = WAKE_WORDS[self.wake_word].name
        return self


def valid_preloads(raw: Any) -> list[Preload] | None:
    """The stored reads that still make sense (a bad one is dropped, not the lot)."""
    if not isinstance(raw, list):
        return None
    found: list[Preload] = []
    for item in raw:
        try:
            found.append(Preload.model_validate(item))
        except ValidationError:
            continue
    return found


def skipped_servers(settings: JarvisSettings) -> frozenset[str]:
    return frozenset(s.strip() for s in settings.voice_skip_servers.split(",") if s.strip())


async def load_settings(session: AsyncSession) -> JarvisSettings:
    raw: dict[str, Any] = await read_plugin_settings(session, PLUGIN_ID)
    clean = {
        k: v for k, v in raw.items() if k in JarvisSettings.model_fields and v not in ("", None)
    }
    if "listen_mode" not in clean and raw.get("barge_in") is True:
        clean["listen_mode"] = "headset"  # the setting it replaced
    if "model" in clean:
        clean["model"] = RETIRED_MODELS.get(str(clean["model"]), clean["model"])
    preloads = valid_preloads(clean.pop("preloads", None))
    try:
        settings = JarvisSettings.model_validate(clean)
    except ValidationError:
        settings = JarvisSettings()
    if preloads is not None:
        settings.preloads = preloads
    return settings


class SettingsReadOnly(Exception):
    """This Precursor has no ``write_plugin_settings``: the settings page only."""


async def save_setting(session: AsyncSession, key: str, value: Any) -> None:
    """Change one of Jarvis's settings from the backend, keeping the others."""
    write = getattr(plugin_api, "write_plugin_settings", None)
    if write is None:
        raise SettingsReadOnly
    raw = await read_plugin_settings(session, PLUGIN_ID)
    await write(session, PLUGIN_ID, {**raw, key: value})
