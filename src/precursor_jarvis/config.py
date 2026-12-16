"""Jarvis's settings: the plugin's own blob, with defaults for every field."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from precursor.plugin_api import read_plugin_settings

#: The entry point's name, so also the section id (the `/jarvis` route), the
#: settings page id and the settings namespace. Must match `web/src/index.tsx`.
PLUGIN_ID = "jarvis"

#: Voice Live API version the session config is written against.
API_VERSION = "2026-04-10"

DEFAULT_MODEL = "gpt-realtime"
#: Voice Live's realtime models the settings offer, with their names.
REALTIME_MODELS = (
    ("gpt-realtime", "GPT Realtime"),
    ("gpt-realtime-mini", "GPT Realtime mini"),
    ("microsoft-realtime-flash-1", "Microsoft Realtime Flash 1"),
    ("azure-realtime", "Azure Realtime"),
)
DEFAULT_VOICE = "fr-FR-Vivienne:DragonHDLatestNeural"


class JarvisSettings(BaseModel):
    """What the settings page edits. Unknown or invalid values fall back to defaults."""

    model: str = DEFAULT_MODEL
    voice: str = DEFAULT_VOICE
    #: BCP-47 language of the user's speech; empty uses the app's Speech language.
    language: str = ""
    #: Silence that ends the user's turn. Lower answers faster, higher cuts less.
    silence_ms: int = Field(default=500, ge=200, le=2000)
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


def skipped_servers(settings: JarvisSettings) -> frozenset[str]:
    return frozenset(s.strip() for s in settings.voice_skip_servers.split(",") if s.strip())


async def load_settings(session: AsyncSession) -> JarvisSettings:
    raw: dict[str, Any] = await read_plugin_settings(session, PLUGIN_ID)
    clean = {
        k: v for k, v in raw.items() if k in JarvisSettings.model_fields and v not in ("", None)
    }
    try:
        return JarvisSettings.model_validate(clean)
    except ValidationError:
        return JarvisSettings()
