"""Spoken commands are whole short utterances, never words inside a request."""

from __future__ import annotations

import pytest

from precursor_jarvis.commands import detect


@pytest.mark.parametrize(
    ("said", "command"),
    [
        ("Stop !", "stop"),
        ("Jarvis, tais-toi.", "stop"),
        ("OK Jarvis, pause.", "pause"),
        ("Reprends.", "resume"),
        ("Nouvelle discussion", "new_session"),
        ("Merci Jarvis, au revoir !", "end_session"),
        ("Mettre en pause, on est.", "pause"),
        ("Bon, on est en pause.", "pause"),
        ("Mets en pause s'il te plaît", "pause"),
    ],
)
def test_short_commands_are_recognised(said: str, command: str) -> None:
    assert detect(said) == command


@pytest.mark.parametrize(
    "said",
    [
        "Arrête de me parler du budget et passe aux risques.",
        "Fais une pause dans le planning de la migration",
        "Jarvis",
        "",
        "Stop, et dis-moi plutôt quelle est la météo demain à Lyon",
        "Stop les notifications",
        "C'est quoi une pause café ?",
    ],
)
def test_requests_are_not_commands(said: str) -> None:
    assert detect(said) is None


@pytest.mark.parametrize(
    ("said", "command"),
    [
        ("Fin de la session.", "end_session"),
        ("Bon, fin de la discussion", "end_session"),
        ("Termine la conversation, merci.", "end_session"),
        ("On s'arrête là.", "end_session"),
        ("Arrêter la session.", "end_session"),
        ("Keops, arrête la session", "end_session"),
    ],
)
def test_ending_a_session_has_several_phrasings(said: str, command: str) -> None:
    assert detect(said) == command


@pytest.mark.parametrize(
    ("said", "command"),
    [
        ("Keops, stop.", "stop"),
        ("Kéops pause", "pause"),
        ("OK Keops, reprends.", "resume"),
        ("Merci Keops, au revoir !", "end_session"),
    ],
)
def test_the_assistants_own_name_is_ignored_around_a_command(said: str, command: str) -> None:
    assert detect(said, "Keops") == command


def test_another_name_still_makes_a_request() -> None:
    assert detect("Keops, stop.") is None
    assert detect("Keops", "Keops") is None
