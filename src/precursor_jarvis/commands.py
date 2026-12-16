"""Short spoken commands that act at once, before the model answers.

A command is a whole utterance of a few words ("stop", "Jarvis, pause",
"nouvelle discussion"), never a word inside a sentence: "stop" in "arrête de
me parler du budget" is a request for the model, not a command. A phrase of
two words or more may come with a couple of stray words around it ("mettre en
pause, on est"), which transcription often adds; a single word must stand
alone.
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
    "pause": (
        "pause",
        "en pause",
        "mets toi en pause",
        "mets en pause",
        "met en pause",
        "mettre en pause",
        "fais une pause",
        "on fait une pause",
        "attends",
        "attends un peu",
        "mode pause",
    ),
    "resume": (
        "reprends",
        "reprend",
        "on reprend",
        "tu peux reprendre",
        "reprends l ecoute",
        "je suis la",
        "reviens",
    ),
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
        "fin de la session",
        "fin de discussion",
        "fin de la discussion",
        "fin de conversation",
        "fin de la conversation",
        "termine la session",
        "termine la discussion",
        "termine la conversation",
        "ferme la session",
        "arrete la session",
        "arreter la session",
        "arrete la discussion",
        "on s arrete la",
        "on arrete la",
        "c est fini",
        "a demain",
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
#: Stray words allowed before or after a phrase of two words or more.
_STRAY = 2

_LOOKUP = {phrase: command for command, phrases in _PHRASES.items() for phrase in phrases}
#: Longest first, so "mets en pause" wins over "en pause".
_LONG = sorted((p.split() for p in _LOOKUP if " " in p), key=len, reverse=True)


def detect(transcript: str, name: str = "") -> Command | None:
    """The command `transcript` is, if it is nothing but one.

    `name` is the assistant's name: like "Jarvis", it may be said around a
    command ("Keops, stop") without changing it.
    """
    filler = _FILLER | frozenset(normalize(name).split())
    core = [w for w in normalize(transcript).split() if w not in filler]
    if not core or len(core) > _MAX_WORDS:
        return None
    if (exact := _LOOKUP.get(" ".join(core))) is not None:
        return exact
    for phrase in _LONG:
        n = len(phrase)
        if len(core) - n <= _STRAY and (core[:n] == phrase or core[-n:] == phrase):
            return _LOOKUP[" ".join(phrase)]
    return None
