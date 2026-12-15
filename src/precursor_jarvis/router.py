"""Jarvis's API: its status, its recent lines, and the live voice WebSocket."""

from __future__ import annotations

import contextlib
import json
import logging
from dataclasses import asdict

import websockets
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlalchemy.ext.asyncio import AsyncSession

from precursor.plugin_api import (
    ConversationRef,
    SessionLocal,
    SpeechAuthError,
    ensure_chat,
    find_conversation,
    get_session,
    recent_chat_messages,
    recent_conversations,
    resolve_speech_service_auth,
)
from precursor_jarvis.config import PLUGIN_ID, load_settings
from precursor_jarvis.relay import Relay, voice_live_url
from precursor_jarvis.schemas import ConversationOut, HistoryLine, JarvisStatus
from precursor_jarvis.session import CHAT_PROMPT, CHAT_TITLE, instructions, session_config

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/jarvis", tags=["jarvis"])

_HISTORY_IN_PROMPT = 12


async def _chat(session: AsyncSession) -> ConversationRef:
    return await ensure_chat(session, PLUGIN_ID, title=CHAT_TITLE, system_prompt=CHAT_PROMPT)


@router.get("/status", response_model=JarvisStatus)
async def jarvis_status(session: AsyncSession = Depends(get_session)) -> JarvisStatus:
    settings = await load_settings(session)
    chat = await _chat(session)
    problem: str | None = None
    try:
        await resolve_speech_service_auth(session)
    except SpeechAuthError as exc:
        problem = str(exc)
    except Exception as exc:  # the Azure CLI may be missing or signed out
        problem = f"Azure sign-in failed: {exc}"
    return JarvisStatus(
        ready=problem is None,
        problem=problem,
        chat=ConversationOut(**asdict(chat)),
        model=settings.model,
        voice=settings.voice,
    )


@router.get("/conversations/{public_id}", response_model=ConversationOut)
async def conversation(
    public_id: str, session: AsyncSession = Depends(get_session)
) -> ConversationOut:
    """A topic, chat or agent by public id, so the page can open a search hit."""
    ref = await find_conversation(session, public_id)
    if ref is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    return ConversationOut(**asdict(ref))


@router.get("/history", response_model=list[HistoryLine])
async def history(
    limit: int = 30, session: AsyncSession = Depends(get_session)
) -> list[HistoryLine]:
    chat = await _chat(session)
    lines = await recent_chat_messages(session, chat.id, limit=max(1, min(limit, 200)))
    return [HistoryLine(role=line.role, content=line.content) for line in lines]


async def _open_session(
    browser: WebSocket,
) -> tuple[websockets.ClientConnection, ConversationRef] | None:
    """Connect to Voice Live and configure the session; tell the page and return None on failure."""
    async with SessionLocal() as session:
        settings = await load_settings(session)
        chat = await _chat(session)
        try:
            auth = await resolve_speech_service_auth(session)
        except Exception as exc:  # SpeechAuthError, or the Azure CLI failing
            await _fail(browser, str(exc))
            return None
        recent = await recent_conversations(session, limit=8, exclude_chat_id=chat.id)
        lines = await recent_chat_messages(session, chat.id, limit=_HISTORY_IN_PROMPT)
    language = settings.language or auth.language
    try:
        upstream = await websockets.connect(
            voice_live_url(auth.host, settings.model),
            additional_headers=auth.headers,
            max_size=None,
            open_timeout=15,
        )
    except Exception as exc:
        logger.warning("Voice Live connection failed: %s", exc)
        await _fail(browser, f"Could not reach Voice Live: {exc}")
        return None
    config = session_config(settings, instructions(settings, recent, lines), language)
    await upstream.send(json.dumps({"type": "session.update", "session": config}))
    await browser.send_text(json.dumps({"type": "jarvis.ready", "chat": asdict(chat)}))
    return upstream, chat


async def _fail(browser: WebSocket, message: str) -> None:
    await browser.send_text(json.dumps({"type": "error", "error": {"message": message}}))
    await browser.close()


@router.websocket("/live")
async def live(browser: WebSocket) -> None:
    await browser.accept()
    opened = await _open_session(browser)
    if opened is None:
        return
    upstream, chat = opened
    try:
        await Relay(browser, upstream, chat).run()
    except WebSocketDisconnect:
        pass
    finally:
        await upstream.close()
        with contextlib.suppress(Exception):
            await browser.close()
