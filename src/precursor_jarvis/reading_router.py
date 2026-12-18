"""Read a reply aloud: post its text, then play the audio of what was posted."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from precursor.plugin_api import get_session, resolve_speech_service_auth
from precursor_jarvis import reading
from precursor_jarvis.config import load_settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/jarvis/readings", tags=["jarvis"])


class ReadingIn(BaseModel):
    #: The message's raw markdown; what can't be said (code, tables) is left out.
    text: str = Field(max_length=reading.MAX_CHARS * 2)


class ReadingOut(BaseModel):
    id: str
    #: Where an ``<audio>`` element fetches the audio (MP3, streamed).
    url: str


@router.post("", response_model=ReadingOut, status_code=status.HTTP_201_CREATED)
async def create_reading(body: ReadingIn) -> ReadingOut:
    try:
        reading_id = reading.READINGS.add(body.text)
    except reading.NothingToRead as exc:
        raise HTTPException(422, str(exc)) from None
    return ReadingOut(id=reading_id, url=f"{router.prefix}/{reading_id}/audio")


@router.get("/{reading_id}/audio", response_class=StreamingResponse)
async def reading_audio(
    reading_id: str, session: AsyncSession = Depends(get_session)
) -> StreamingResponse:
    parts = reading.READINGS.get(reading_id)
    if parts is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reading not found")
    settings = await load_settings(session)
    try:
        auth = await resolve_speech_service_auth(session)
    except Exception as exc:  # SpeechAuthError, or the Azure CLI failing
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc)) from exc
    voice = reading.tts_voice(settings.voice)
    language = settings.language or auth.language

    async def body() -> AsyncIterator[bytes]:
        async with httpx.AsyncClient(timeout=httpx.Timeout(30, connect=10)) as client:
            try:
                async for chunk in reading.audio(client, auth, parts, voice, language):
                    yield chunk
            except httpx.HTTPError as exc:
                # The headers are gone: the element ends where the audio does.
                logger.warning("Jarvis read aloud: synthesis failed: %s", exc)

    return StreamingResponse(body(), media_type="audio/mpeg", headers={"Cache-Control": "no-store"})
