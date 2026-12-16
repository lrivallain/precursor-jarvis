"""Tell Jarvis's own voice, picked up by the microphone, from the user's.

The browser's echo cancellation and the page's barge-in gate do most of the
work; this is the safety net for what leaks through on speakers. A user turn
is a suspect only when it started while Jarvis was heard or answering (or just
after). A suspect is an echo when most of it repeats what Jarvis just said, as
one stretch or word by word (the transcription of an echo is approximate), or
when it is only a word or two: a fragment of Jarvis, mangled.
"""

from __future__ import annotations

import re
import time
import unicodedata
from collections.abc import Callable
from difflib import SequenceMatcher

#: How long after Jarvis stops a new turn may still be its tail. Long enough
#: for the page's own lag (its playback report, a cut reply's last buffer) and
#: for room reverberation; a turn this soon that repeats Jarvis is its echo.
_TAIL_S = 4.0
#: Jarvis's recent speech kept for comparison, in characters.
_KEEP = 1200
#: Shorter turns are never dropped: too little to compare.
_MIN_CHARS = 8
#: The share of the turn that must repeat Jarvis, as one run of text or in words.
_RATIO = 0.6
#: Words this long carry the meaning; shorter ones are in every sentence.
_WORD = 4
#: A suspect this short (in words), started while Jarvis talked, is taken for
#: a fragment of Jarvis, unless it is a short answer the user would give.
_FRAGMENT_WORDS = 2
_ANSWERS = frozenset(
    [
        "oui",
        "non",
        "ouais",
        "si",
        "ok",
        "okay",
        "d",
        "accord",
        "merci",
        "vas",
        "y",
        "parfait",
        "exactement",
        "voila",
        "bien",
        "sur",
        "yes",
        "no",
    ]
)

_NOT_WORD = re.compile(r"[^a-z0-9]+")
#: "09h30" heard back for "9h30": leading zeros say nothing.
_LEADING_ZEROS = re.compile(r"\b0+(?=\d)")


def normalize(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text.lower())
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return _LEADING_ZEROS.sub("", _NOT_WORD.sub(" ", plain).strip())


def repeats(turn: str, spoken: str) -> bool:
    """Whether most of `turn` is one stretch of `spoken` (both normalized)."""
    if len(turn) < _MIN_CHARS or not spoken:
        return False
    match = SequenceMatcher(None, turn, spoken, autojunk=False).find_longest_match(
        0, len(turn), 0, len(spoken)
    )
    return match.size / len(turn) >= _RATIO or shares_words(turn, spoken)


def shares_words(turn: str, spoken: str) -> bool:
    """Whether most of `turn`'s meaningful words were just said by Jarvis."""
    words = [w for w in turn.split() if len(w) >= _WORD]
    if len(words) < 2:
        return False
    said = {w for w in spoken.split() if len(w) >= _WORD}
    return sum(w in said for w in words) / len(words) >= _RATIO


class EchoGuard:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._now = clock
        self._spoken = ""
        self._playing = False
        self._stopped_at = float("-inf")
        self._suspects: set[str] = set()
        #: Why the last ``is_echo`` answered as it did (for the log).
        self.last_reason = ""
        # Suspects that started while Jarvis was talking, not in its tail.
        self._over: set[str] = set()

    def heard(self, text: str) -> None:
        """Jarvis said `text` (a transcript delta)."""
        self._spoken = (self._spoken + " " + normalize(text))[-_KEEP:]

    def playback(self, playing: bool) -> None:
        if self._playing and not playing:
            self._stopped_at = self._now()
        self._playing = playing

    def speech_started(self, item_id: str, *, responding: bool = False) -> None:
        """A user turn starts; `responding`: Jarvis is generating an answer."""
        if responding or self._playing:
            self._over.add(item_id)
        if item_id in self._over or self._now() - self._stopped_at < _TAIL_S:
            self._suspects.add(item_id)

    def is_echo(self, item_id: str, transcript: str, *, command: bool = False) -> bool:
        """Whether a turn is Jarvis heard back; a `command` is never a mere fragment."""
        if item_id not in self._suspects:
            self.last_reason = f"not suspect (playing={self._playing}, since stop={self._now() - self._stopped_at:.1f}s)"
            return False
        self._suspects.discard(item_id)
        over = item_id in self._over
        self._over.discard(item_id)
        turn = normalize(transcript)
        if over and not command and is_fragment(turn):
            self.last_reason = "fragment over Jarvis"
            return True
        # A command is an echo only if Jarvis said those very words: a close
        # match ("fin de la session" after "mettre fin à la session ?") is the
        # user answering, and dropping it leaves them unable to stop or leave.
        echo = f" {turn} " in f" {self._spoken} " if command else repeats(turn, self._spoken)
        self.last_reason = f"suspect ({'over' if over else 'tail'}), repeats={echo}"
        return echo


def is_fragment(turn: str) -> bool:
    """A word or two that is no answer: what an echo's transcription looks like."""
    words = turn.split()
    return 0 < len(words) <= _FRAGMENT_WORDS and not all(w in _ANSWERS for w in words)
