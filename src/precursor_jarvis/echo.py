"""Tell Jarvis's own voice, picked up by the microphone, from the user's.

The browser's echo cancellation does most of the work; this is the safety
net for what leaks through on speakers. A user turn is a suspect only when it
started while Jarvis was heard (or just after), and it is an echo when most of
it repeats what Jarvis just said.
"""

from __future__ import annotations

import re
import time
import unicodedata
from collections.abc import Callable
from difflib import SequenceMatcher

#: How long after Jarvis stops a new turn may still be its tail.
_TAIL_S = 1.5
#: Jarvis's recent speech kept for comparison, in characters.
_KEEP = 1200
#: Shorter turns are never dropped: too little to compare.
_MIN_CHARS = 8
#: The share of the turn that must repeat Jarvis, as one run of text.
_RATIO = 0.6

_NOT_WORD = re.compile(r"[^a-z0-9]+")


def normalize(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text.lower())
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return _NOT_WORD.sub(" ", plain).strip()


def repeats(turn: str, spoken: str) -> bool:
    """Whether most of `turn` is one stretch of `spoken` (both normalized)."""
    if len(turn) < _MIN_CHARS or not spoken:
        return False
    match = SequenceMatcher(None, turn, spoken, autojunk=False).find_longest_match(
        0, len(turn), 0, len(spoken)
    )
    return match.size / len(turn) >= _RATIO


class EchoGuard:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._now = clock
        self._spoken = ""
        self._playing = False
        self._stopped_at = float("-inf")
        self._suspects: set[str] = set()

    def heard(self, text: str) -> None:
        """Jarvis said `text` (a transcript delta)."""
        self._spoken = (self._spoken + " " + normalize(text))[-_KEEP:]

    def playback(self, playing: bool) -> None:
        if self._playing and not playing:
            self._stopped_at = self._now()
        self._playing = playing

    def speech_started(self, item_id: str) -> None:
        if self._playing or self._now() - self._stopped_at < _TAIL_S:
            self._suspects.add(item_id)

    def is_echo(self, item_id: str, transcript: str) -> bool:
        if item_id not in self._suspects:
            return False
        self._suspects.discard(item_id)
        return repeats(normalize(transcript), self._spoken)
