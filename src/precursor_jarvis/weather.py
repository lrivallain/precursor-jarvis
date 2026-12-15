"""The weather of one place, read ahead (Open-Meteo, no key): now, today and tomorrow.

Asked out loud often enough that a model turn with a web tool (5 to 8 s) is
worth saving. Only used when the user sets a place (``weather_place``).
"""

from __future__ import annotations

from typing import Any

import httpx

GEOCODE = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST = "https://api.open-meteo.com/v1/forecast"

#: WMO weather codes, as said in French.
_CODES = {
    0: "ciel dégagé",
    1: "plutôt dégagé",
    2: "partiellement nuageux",
    3: "couvert",
    45: "brouillard",
    48: "brouillard givrant",
    51: "bruine légère",
    53: "bruine",
    55: "bruine forte",
    56: "bruine verglaçante",
    57: "bruine verglaçante forte",
    61: "pluie faible",
    63: "pluie",
    65: "forte pluie",
    66: "pluie verglaçante",
    67: "forte pluie verglaçante",
    71: "neige faible",
    73: "neige",
    75: "forte neige",
    77: "grains de neige",
    80: "averses",
    81: "averses",
    82: "fortes averses",
    85: "averses de neige",
    86: "fortes averses de neige",
    95: "orage",
    96: "orage avec grêle",
    99: "orage avec forte grêle",
}

_cache: dict[str, tuple[float, float, str]] = {}


def describe(code: Any) -> str:
    try:
        return _CODES.get(int(code), "temps variable")
    except (TypeError, ValueError):
        return "temps variable"


def format_weather(place: str, data: dict[str, Any]) -> str:
    """Now, today and tomorrow, in a few short lines."""
    now = data.get("current") or {}
    daily = data.get("daily") or {}
    lines = [f"Météo à {place} :"]
    if now:
        lines.append(
            f"- maintenant : {round(now.get('temperature_2m', 0))} °C "
            f"(ressenti {round(now.get('apparent_temperature', 0))} °C), "
            f"{describe(now.get('weather_code'))}, vent {round(now.get('wind_speed_10m', 0))} km/h"
        )
    for i, label in enumerate(("aujourd'hui", "demain")):
        try:
            low = round(daily["temperature_2m_min"][i])
            high = round(daily["temperature_2m_max"][i])
            rain = daily.get("precipitation_probability_max", [None, None])[i]
            code = daily.get("weather_code", [None, None])[i]
        except (KeyError, IndexError, TypeError):
            continue
        risk = f", pluie {rain} %" if rain is not None else ""
        lines.append(f"- {label} : {low} à {high} °C, {describe(code)}{risk}")
    return "\n".join(lines)


async def read(client: httpx.AsyncClient, place: str) -> str:
    """The weather text of ``place`` (geocoded once per process)."""
    key = place.strip().lower()
    if key not in _cache:
        found = await client.get(GEOCODE, params={"name": place, "count": 1, "language": "fr"})
        found.raise_for_status()
        hit = (found.json().get("results") or [None])[0]
        if not hit:
            raise ValueError(f"unknown place {place!r}")
        _cache[key] = (hit["latitude"], hit["longitude"], hit.get("name") or place)
    lat, lon, name = _cache[key]
    response = await client.get(
        FORECAST,
        params={
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
            "daily": "temperature_2m_min,temperature_2m_max,precipitation_probability_max,weather_code",
            "forecast_days": 2,
            "timezone": "auto",
        },
    )
    response.raise_for_status()
    return format_weather(name, response.json())
