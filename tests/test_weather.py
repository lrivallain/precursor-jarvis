"""Weather read ahead: what is said of it."""

from __future__ import annotations

from precursor_jarvis.weather import describe, format_weather


def test_format_weather_says_now_today_and_tomorrow() -> None:
    data = {
        "current": {
            "temperature_2m": 7.4,
            "apparent_temperature": 5.6,
            "weather_code": 2,
            "wind_speed_10m": 9.6,
        },
        "daily": {
            "temperature_2m_min": [3.2, 4.8],
            "temperature_2m_max": [11.6, 13.1],
            "precipitation_probability_max": [10, 70],
            "weather_code": [2, 61],
        },
    }
    assert format_weather("Lyon", data).splitlines() == [
        "Météo à Lyon :",
        "- maintenant : 7 °C (ressenti 6 °C), partiellement nuageux, vent 10 km/h",
        "- aujourd'hui : 3 à 12 °C, partiellement nuageux, pluie 10 %",
        "- demain : 5 à 13 °C, pluie faible, pluie 70 %",
    ]


def test_unknown_codes_and_missing_days_are_tolerated() -> None:
    assert describe("x") == "temps variable"
    assert describe(42) == "temps variable"
    assert format_weather("Ici", {}) == "Météo à Ici :"
