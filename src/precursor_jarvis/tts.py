"""Speaking a chat's reply: markdown made speakable, cut into sentences, synthesised.

PROTOTYPE of the "Jarvis is the chat's voice" engine: the chat's own model
writes the answer, this reads it out with the Speech resource's REST
synthesis (the same HD voice Voice Live uses), sentence by sentence as the
text streams in.
"""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from xml.sax.saxutils import escape

import httpx

from precursor.plugin_api import SpeechServiceAuth

#: PCM16 mono at 24 kHz, what the page plays (Voice Live's own format).
OUTPUT_FORMAT = "raw-24khz-16bit-mono-pcm"

_FENCE = re.compile(r"```.*?(```|$)", re.S)
_LINK = re.compile(r"\[([^\]]+)\]\([^)]*\)")
_URL = re.compile(r"https?://\S+")
_TABLE_ROW = re.compile(r"^\s*\|.*\|\s*$", re.M)
_MARKS = re.compile(r"[*_`#>~]+")
_BULLET = re.compile(r"^\s*(?:[-+•]|\d+[.)])\s+", re.M)
_SPACES = re.compile(r"[ \t]+")
#: A sentence ends at . ! ? … or a line break, followed by space or the end.
_END = re.compile(r"(?<=[.!?…:;])\s+|\n+")


def speakable(text: str) -> str:
    """What of ``text`` is worth saying: no code, tables, links' targets or markup."""
    out = _FENCE.sub(" ", text)
    out = _TABLE_ROW.sub(" ", out)
    out = _LINK.sub(r"\1", out)
    out = _URL.sub(" ", out)
    out = _BULLET.sub("", out)
    out = _MARKS.sub("", out)
    return _SPACES.sub(" ", out)


class Sentences:
    """Cuts streamed text into sentences ready to speak, as soon as each ends."""

    def __init__(self, min_chars: int = 12) -> None:
        self._buffer = ""
        self._raw = ""
        self.min_chars = min_chars

    def feed(self, delta: str) -> list[str]:
        self._raw += delta
        # A code block is spoken past only once it is closed.
        if self._raw.count("```") % 2 == 1:
            return []
        self._buffer += speakable(self._raw)
        self._raw = ""
        parts = _END.split(self._buffer)
        self._buffer = parts.pop()
        return self._merge(parts)

    def flush(self) -> list[str]:
        rest = speakable(self._raw) if self._raw.count("```") % 2 == 0 else ""
        tail = (self._buffer + rest).strip()
        self._buffer = self._raw = ""
        return [tail] if tail else []

    def _merge(self, parts: list[str]) -> list[str]:
        out: list[str] = []
        carry = ""
        for part in parts:
            carry = f"{carry} {part}".strip() if carry else part.strip()
            if len(carry) >= self.min_chars:
                out.append(carry)
                carry = ""
        if carry:
            self._buffer = f"{carry} {self._buffer}"
        return out


def ssml(text: str, voice: str, language: str) -> str:
    return (
        f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="{language}">'
        f'<voice name="{escape(voice)}">{escape(text)}</voice></speak>'
    )


async def synthesize(
    client: httpx.AsyncClient,
    auth: SpeechServiceAuth,
    text: str,
    voice: str,
    language: str,
    output_format: str = OUTPUT_FORMAT,
) -> AsyncIterator[bytes]:
    """The audio of ``text`` as it arrives (PCM16, 24 kHz, unless ``output_format`` says otherwise)."""
    headers = {
        **auth.headers,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": output_format,
        "User-Agent": "precursor-jarvis",
    }
    url = f"https://{auth.host}/tts/cognitiveservices/v1"
    body = ssml(text, voice, language).encode()
    async with client.stream("POST", url, headers=headers, content=body) as response:
        response.raise_for_status()
        async for chunk in response.aiter_bytes(4800):
            yield chunk
