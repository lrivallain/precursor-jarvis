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
    #: tools), or the session chat's own model, read out by Jarvis (PROTOTYPE).
    engine: Literal["realtime", "chat"] = "realtime"


async def load_settings(session: AsyncSession) -> JarvisSettings:
    raw: dict[str, Any] = await read_plugin_settings(session, PLUGIN_ID)
    clean = {
        k: v for k, v in raw.items() if k in JarvisSettings.model_fields and v not in ("", None)
    }
    try:
        return JarvisSettings.model_validate(clean)
    except ValidationError:
        return JarvisSettings()
