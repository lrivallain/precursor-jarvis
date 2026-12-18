"""Reading a reply aloud, outside any voice session ("Lire avec Jarvis").

The page posts the reply's text and plays what comes back through an
``<audio>`` element: Remote Desktop's multimedia redirection forwards media
elements, not Web Audio. The text is kept here for a short while under an id,
so the element's plain GET can fetch it; the audio is MP3, which a media
element plays as it streams, synthesised a few sentences at a time so the
first words come quickly.
"""

from __future__ import annotations

import secrets
import time
from collections import OrderedDict
from collections.abc import AsyncIterator

import httpx

from precursor.plugin_api import SpeechServiceAuth
from precursor_jarvis.config import DEFAULT_VOICE
from precursor_jarvis.tts import Sentences, speakable, synthesize

#: What a media element plays as it streams.
MP3_FORMAT = "audio-24khz-96kbitrate-mono-mp3"
#: The longest text taken: far past a long reply, well short of a book.
MAX_CHARS = 40_000
#: How much text each synthesis after the first carries.
CHUNK_CHARS = 400
#: How long a posted text can be fetched, and how many are kept.
TTL_SECONDS = 15 * 60
_KEPT = 16


class NothingToRead(ValueError):
    """The text has no words to say (only code, a table, a canvas)."""


def chunks(text: str, size: int = CHUNK_CHARS) -> list[str]:
    """``text`` made speakable and cut in order: the first sentence alone, so the
    audio starts quickly, then sentences grouped up to about ``size`` characters."""
    cut = Sentences(min_chars=1)
    # Code blocks go first, closed or not: a reply cut short still reads.
    said = [*cut.feed(speakable(text)), *cut.flush()]
    sentences = [s for s in said if any(c.isalnum() for c in s)]
    out: list[str] = []
    for sentence in sentences:
        if len(out) >= 2 and len(out[-1]) + 1 + len(sentence) <= size:
            out[-1] = f"{out[-1]} {sentence}"
        else:
            out.append(sentence)
    return out


def tts_voice(voice: str) -> str:
    """The voice the REST synthesis can speak: the realtime models' native voices
    (bare names, no locale) exist only inside Voice Live."""
    return voice if "-" in voice else DEFAULT_VOICE


class Readings:
    """Texts waiting to be read, by id: the last few, for a while."""

    def __init__(self, ttl: float = TTL_SECONDS, kept: int = _KEPT) -> None:
        self._texts: OrderedDict[str, tuple[float, list[str]]] = OrderedDict()
        self.ttl = ttl
        self.kept = kept

    def add(self, text: str) -> str:
        parts = chunks(text[:MAX_CHARS])
        if not parts:
            raise NothingToRead("Nothing to read in this message")
        self._drop_expired()
        reading_id = secrets.token_urlsafe(12)
        self._texts[reading_id] = (time.monotonic() + self.ttl, parts)
        while len(self._texts) > self.kept:
            self._texts.popitem(last=False)
        return reading_id

    def get(self, reading_id: str) -> list[str] | None:
        self._drop_expired()
        found = self._texts.get(reading_id)
        return found[1] if found else None

    def _drop_expired(self) -> None:
        now = time.monotonic()
        for key in [k for k, (until, _) in self._texts.items() if until <= now]:
            del self._texts[key]


READINGS = Readings()


async def audio(
    client: httpx.AsyncClient,
    auth: SpeechServiceAuth,
    parts: list[str],
    voice: str,
    language: str,
) -> AsyncIterator[bytes]:
    """The MP3 of ``parts``, one synthesis after the other, as it arrives."""
    for part in parts:
        async for chunk in synthesize(client, auth, part, voice, language, MP3_FORMAT):
            yield chunk
