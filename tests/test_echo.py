"""Jarvis's own voice, heard back by the microphone, is told from the user's."""

from __future__ import annotations

from precursor_jarvis.echo import EchoGuard, normalize, repeats


class Clock:
    def __init__(self) -> None:
        self.t = 100.0

    def __call__(self) -> float:
        return self.t


def test_text_is_compared_without_case_accents_or_punctuation() -> None:
    assert normalize("Exactement, tout s'emboîte bien !") == "exactement tout s emboite bien"
    assert repeats(
        normalize("Exactement, tout s'emboite bien."),
        normalize("Exactement, tout s'emboîte bien : le Hub"),
    )
    assert not repeats(
        normalize("Et le coût du circuit ?"), normalize("Exactement, tout s'emboîte bien")
    )
    assert not repeats("oui", "oui bien sur")


def test_only_a_turn_started_while_jarvis_was_heard_is_a_suspect() -> None:
    clock = Clock()
    guard = EchoGuard(clock)
    guard.heard("Impeccable, on a maintenant un visuel avec ces éléments.")
    guard.playback(True)
    guard.speech_started("u1")
    guard.playback(False)
    clock.t += 5
    guard.speech_started("u2")
    assert guard.is_echo("u1", "Avec ces éléments.")
    assert not guard.is_echo("u2", "Avec ces éléments.")


def test_the_tail_just_after_jarvis_stops_is_still_a_suspect() -> None:
    clock = Clock()
    guard = EchoGuard(clock)
    guard.heard("Dis-moi ce que tu veux ajuster en priorité")
    guard.playback(True)
    guard.playback(False)
    clock.t += 0.5
    guard.speech_started("u1")
    assert guard.is_echo("u1", "ce que tu veux ajuster en priorité")


def test_the_user_talking_over_jarvis_is_kept() -> None:
    guard = EchoGuard(Clock())
    guard.heard("Le circuit ExpressRoute relie le datacenter au hub")
    guard.playback(True)
    guard.speech_started("u1")
    assert not guard.is_echo("u1", "Attends, ajoute plutôt un VPN de secours")
