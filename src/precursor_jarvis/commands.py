"""Short spoken commands that act at once, before the model answers.

A command is a whole utterance of a few words ("stop", "Jarvis, pause",
"nouvelle discussion"), never a word inside a sentence: "stop" in "arrête de
me parler du budget" is a request for the model, not a command.
"""

from __future__ import annotations

from typing import Literal

from precursor_jarvis.echo import normalize

Command = Literal["stop", "pause", "resume", "new_session", "end_session"]

_PHRASES: dict[Command, tuple[str, ...]] = {
    "stop": (
        "stop",
        "stoppe",
        "arrete",
        "arrete toi",
        "tais toi",
        "chut",
        "silence",
        "ca suffit",
        "c est bon",
        "stop stop",
    ),
    "pause": ("pause", "mets toi en pause", "en pause", "attends", "attends un peu", "mode pause"),
    "resume": ("reprends", "reprend", "on reprend", "tu peux reprendre", "je suis la", "reviens"),
    "new_session": (
        "nouvelle discussion",
        "nouvelle conversation",
        "nouvelle session",
        "on change de sujet",
        "repartons de zero",
        "on recommence",
    ),
    "end_session": (
        "fin de session",
        "termine la session",
        "au revoir",
        "bonne nuit",
        "a plus tard",
        "c est tout pour aujourd hui",
    ),
}

#: Words that may surround a command without changing it.
_FILLER = frozenset(
    {"jarvis", "ok", "okay", "bon", "euh", "allez", "merci", "s", "il", "te", "plait", "stp"}
)
_MAX_WORDS = 6

_LOOKUP = {phrase: command for command, phrases in _PHRASES.items() for phrase in phrases}


def detect(transcript: str) -> Command | None:
    """The command `transcript` is, if it is nothing but one."""
    words = normalize(transcript).split()
    if not words or len(words) > _MAX_WORDS:
        return None
    core = [w for w in words if w not in _FILLER]
    return _LOOKUP.get(" ".join(core)) if core else None
