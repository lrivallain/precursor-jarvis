from __future__ import annotations

from precursor_jarvis import voices


def test_parse_keeps_named_voices_and_marks_hd_ones() -> None:
    payload = [
        {"ShortName": "fr-FR-Remy:DragonHDLatestNeural", "LocalName": "Rémy Dragon HD Latest", "Locale": "fr-FR",
         "LocaleName": "French (France)", "Gender": "Male"},
        {"ShortName": "fr-FR-DeniseNeural", "DisplayName": "Denise", "Locale": "fr-FR",
         "LocaleName": "French (France)", "Gender": "Female"},
        {"DisplayName": "no short name"},
        "not a voice",
    ]  # fmt: skip
    found = voices.parse(payload)
    assert [(v.name, v.label, v.hd) for v in found] == [
        ("fr-FR-Remy:DragonHDLatestNeural", "Rémy", True),
        ("fr-FR-DeniseNeural", "Denise", False),
    ]


def test_parse_ignores_an_unexpected_answer() -> None:
    assert voices.parse({"error": "nope"}) == []


def test_languages_are_unique_and_sorted_by_name() -> None:
    found = voices.parse(
        [
            {"ShortName": "fr-FR-A", "Locale": "fr-FR", "LocaleName": "French (France)"},
            {"ShortName": "en-US-B", "Locale": "en-US", "LocaleName": "English (United States)"},
            {"ShortName": "fr-FR-C", "Locale": "fr-FR", "LocaleName": "French (France)"},
        ]
    )
    assert voices.languages(found) == [
        ("en-US", "English (United States)"),
        ("fr-FR", "French (France)"),
    ]
