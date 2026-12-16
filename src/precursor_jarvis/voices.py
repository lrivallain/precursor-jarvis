"""The voices Jarvis can speak with, and the languages they cover.

Azure's voices come from the Speech resource's own list, read once a day. The
realtime models also have native voices, in every language, which only the
realtime engine can use: the other engines read replies with Azure's speech
synthesis.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass
from typing import Any

import httpx

from precursor.plugin_api import SpeechServiceAuth

TTL_SECONDS = 24 * 3600
#: The HD voices' names end with their family ("Remy Dragon HD Latest"); the
#: settings list them under their own heading instead.
_HD_SUFFIX = re.compile(r"\s+Dragon HD.*$")

#: The native voices of the realtime models.
NATIVE_VOICES = (
    "alloy", "ash", "ballad", "cedar", "coral", "echo", "marin", "sage", "shimmer", "verse",
)  # fmt: skip


@dataclass(frozen=True)
class Voice:
    name: str
    label: str
    locale: str
    locale_name: str
    gender: str
    hd: bool


def parse(payload: Any) -> list[Voice]:
    """Azure's ``voices/list`` answer, one entry per voice that has a short name."""
    voices = []
    for item in payload if isinstance(payload, list) else []:
        name = item.get("ShortName") if isinstance(item, dict) else None
        if not isinstance(name, str) or not name:
            continue
        hd = "DragonHD" in name
        label = str(item.get("LocalName") or item.get("DisplayName") or name)
        voices.append(
            Voice(
                name=name,
                label=_HD_SUFFIX.sub("", label) if hd else label,
                locale=str(item.get("Locale") or ""),
                locale_name=str(item.get("LocaleName") or item.get("Locale") or ""),
                gender=str(item.get("Gender") or ""),
                hd=hd,
            )
        )
    return voices


def languages(voices: list[Voice]) -> list[tuple[str, str]]:
    """The languages the voices speak, as ``(locale, name)`` sorted by name."""
    seen = {v.locale: v.locale_name for v in voices if v.locale}
    return sorted(seen.items(), key=lambda item: item[1].casefold())


_cache: dict[str, tuple[float, list[Voice]]] = {}


async def list_voices(auth: SpeechServiceAuth) -> list[Voice]:
    """The resource's voices, read at most once a day."""
    cached = _cache.get(auth.host)
    if cached and time.monotonic() - cached[0] < TTL_SECONDS:
        return cached[1]
    url = f"https://{auth.host}/tts/cognitiveservices/voices/list"
    headers = {**auth.headers, "User-Agent": "precursor-jarvis"}
    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(url, headers=headers)
        response.raise_for_status()
    voices = parse(response.json())
    _cache[auth.host] = (time.monotonic(), voices)
    return voices
