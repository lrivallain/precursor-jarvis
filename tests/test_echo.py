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


def test_an_approximate_transcription_of_jarvis_is_still_its_echo() -> None:
    guard = EchoGuard(Clock())
    guard.heard("Je dirais que je suis d'humeur… servile, avec une pointe de malice.")
    guard.playback(True)
    guard.speech_started("u1")
    assert guard.is_echo("u1", "On dirait que je suis d'humeur.")


def test_a_word_or_two_over_jarvis_is_a_fragment_unless_a_command() -> None:
    guard = EchoGuard(Clock())
    guard.heard("Je me porte comme un charme.")
    guard.speech_started("u1", responding=True)
    guard.speech_started("u2", responding=True)
    assert guard.is_echo("u1", "Tu es.")
    assert not guard.is_echo("u2", "Stop.", command=True)


def test_a_quick_answer_is_kept() -> None:
    clock = Clock()
    guard = EchoGuard(clock)
    guard.heard("Tu veux que je creuse ?")
    guard.playback(True)
    guard.speech_started("u1")
    guard.playback(False)
    clock.t += 0.5
    guard.speech_started("u2")
    assert not guard.is_echo("u1", "Oui.")
    assert not guard.is_echo("u2", "Vas-y.")


def test_a_short_turn_after_jarvis_stopped_is_not_a_fragment() -> None:
    clock = Clock()
    guard = EchoGuard(clock)
    guard.heard("Je regarde ça.")
    guard.playback(True)
    guard.playback(False)
    clock.t += 0.5
    guard.speech_started("u1")
    assert not guard.is_echo("u1", "Et Lyon ?")


def test_a_time_heard_back_with_a_leading_zero_is_still_an_echo() -> None:
    now = [100.0]
    guard = EchoGuard(clock=lambda: now[0])
    guard.heard("D'abord, à 9h30, il y a le Coproj LDH.")
    guard.playback(True)
    guard.speech_started("u1")
    assert guard.is_echo("u1", "D'abord à 09h30.")


def test_a_repeat_a_few_seconds_after_jarvis_stops_is_its_tail() -> None:
    now = [100.0]
    guard = EchoGuard(clock=lambda: now[0])
    guard.heard("Oui, à 9h30 tu as deux réunions qui se chevauchent.")
    guard.playback(True)
    now[0] += 5
    guard.playback(False)
    now[0] += 3
    guard.speech_started("u1")
    assert guard.is_echo("u1", "Oui, à 9h30.")


def test_a_command_close_to_what_jarvis_said_is_the_user() -> None:
    guard = EchoGuard(Clock())
    guard.heard("Tu veux mettre fin à la session ?")
    guard.speech_started("u1", responding=True)
    assert not guard.is_echo("u1", "Fin de la session.", command=True)


def test_a_command_jarvis_said_word_for_word_is_its_echo() -> None:
    guard = EchoGuard(Clock())
    guard.heard("Pour terminer, dis fin de la session.")
    guard.speech_started("u1", responding=True)
    assert guard.is_echo("u1", "Fin de la session.", command=True)
