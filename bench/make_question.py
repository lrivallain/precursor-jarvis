"""Synthesise French test questions as raw PCM16 24 kHz mono (the input Voice Live expects)."""

from __future__ import annotations

import asyncio
from pathlib import Path

import httpx

from common import HOST, token

QUESTIONS = {
    "q1": "Bonjour Jarvis. Quelle est la ville la plus peuplée de Belgique, et combien d'habitants a-t-elle ?",
    "q2": "Donne-moi trois idées pour organiser ma semaine de travail.",
    "q4": "Lance un chat pour comparer pytest, unittest et hypothesis pour nos tests Python.",
    "q3": "Crée tout de suite un topic intitulé Migration Postgres pour étudier les options de migration de notre base SQLite vers Postgres. Ne me demande pas confirmation.",
}


async def main() -> None:
    bearer = await token()
    async with httpx.AsyncClient(timeout=30) as client:
        for name, text in QUESTIONS.items():
            ssml = (
                "<speak version='1.0' xml:lang='fr-FR'><voice name='fr-FR-HenriNeural'>"
                f"{text}</voice></speak>"
            )
            r = await client.post(
                f"https://{HOST}/tts/cognitiveservices/v1",
                content=ssml.encode(),
                headers={
                    "Authorization": f"Bearer {bearer}",
                    "Content-Type": "application/ssml+xml",
                    "X-Microsoft-OutputFormat": "raw-24khz-16bit-mono-pcm",
                },
            )
            r.raise_for_status()
            Path(f"{name}.pcm").write_bytes(r.content)
            print(name, f"{len(r.content) / 48000:.1f}s of audio")


asyncio.run(main())
