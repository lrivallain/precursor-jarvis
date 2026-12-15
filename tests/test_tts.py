"""Turning a chat's streamed reply into sentences worth saying."""

from __future__ import annotations

from precursor_jarvis.tts import Sentences, speakable, ssml


def test_speakable_drops_code_tables_links_and_markup() -> None:
    text = (
        "**Voici** le plan :\n- un [topic](/t/abc)\n- voir https://x.y/z\n"
        "| a | b |\n|---|---|\n```py\nprint(1)\n```\nFin."
    )
    said = speakable(text)
    assert "print" not in said and "|" not in said and "http" not in said and "**" not in said
    assert "Voici le plan" in said and "un topic" in said and "Fin." in said


def test_sentences_come_out_as_soon_as_they_end() -> None:
    cut = Sentences()
    assert cut.feed("Bonjour, je regarde") == []
    assert cut.feed(" ça tout de suite. Le budget") == ["Bonjour, je regarde ça tout de suite."]
    assert cut.feed(" est validé !\nEt ensuite") == ["Le budget est validé !"]
    assert cut.flush() == ["Et ensuite"]


def test_short_bits_are_kept_for_the_next_sentence() -> None:
    cut = Sentences(min_chars=12)
    assert cut.feed("Oui. D'accord, on y va. ") == ["Oui. D'accord, on y va."]


def test_a_code_block_waits_until_it_is_closed() -> None:
    cut = Sentences()
    assert cut.feed("Voici le code :\n```py\nx = 1\n") == []
    assert cut.feed("```\nC'est tout.") == ["Voici le code :"]
    assert cut.flush() == ["C'est tout."]


def test_ssml_escapes_the_text() -> None:
    assert "&lt;b&gt;" in ssml("<b> & co", "fr-FR-Remy:DragonHDLatestNeural", "fr-FR")
