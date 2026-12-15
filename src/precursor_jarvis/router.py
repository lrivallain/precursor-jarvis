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
    OwnedChat,
    PluginConversationError,
    SessionLocal,
    SpeechAuthError,
    archive_chat,
    find_conversation,
    get_session,
    recent_chat_messages,
    recent_conversations,
    rename_chat,
    resolve_speech_service_auth,
    tool_servers,
)
from precursor_jarvis import sessions
from precursor_jarvis.chat_voice import ChatVoiceRelay
from precursor_jarvis.config import PLUGIN_ID, load_settings
from precursor_jarvis.relay import Relay, voice_live_url
from precursor_jarvis.schemas import (
    ConversationOut,
    HistoryLine,
    JarvisStatus,
    SessionOut,
    SessionRename,
)
from precursor_jarvis.session import instructions, session_config

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/jarvis", tags=["jarvis"])

_HISTORY_IN_PROMPT = 12


def _session_out(item: OwnedChat) -> SessionOut:
    return SessionOut(
        chat=ConversationOut(**asdict(item.chat)),
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


async def _owned_or_404(session: AsyncSession, public_id: str) -> ConversationRef:
    chat = await sessions.owned(session, public_id)
    if chat is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
    return chat


@router.get("/status", response_model=JarvisStatus)
async def jarvis_status(session: AsyncSession = Depends(get_session)) -> JarvisStatus:
    settings = await load_settings(session)
    problem: str | None = None
    try:
        await resolve_speech_service_auth(session)
    except SpeechAuthError as exc:
        problem = str(exc)
    except Exception as exc:  # the Azure CLI may be missing or signed out
        problem = f"Azure sign-in failed: {exc}"
    return JarvisStatus(
        ready=problem is None, problem=problem, model=settings.model, voice=settings.voice
    )


@router.get("/sessions", response_model=list[SessionOut])
async def list_sessions(
    limit: int = 50, session: AsyncSession = Depends(get_session)
) -> list[SessionOut]:
    """Jarvis's voice sessions, most recent first."""
    return [
        _session_out(item) for item in await sessions.sessions(session, max(1, min(limit, 200)))
    ]


@router.patch("/sessions/{public_id}", status_code=status.HTTP_204_NO_CONTENT)
async def rename_session(
    public_id: str, body: SessionRename, session: AsyncSession = Depends(get_session)
) -> None:
    await _owned_or_404(session, public_id)
    await rename_chat(session, PLUGIN_ID, public_id, body.title)


@router.delete("/sessions/{public_id}", status_code=status.HTTP_204_NO_CONTENT)
async def archive_session(public_id: str, session: AsyncSession = Depends(get_session)) -> None:
    """Archive a session: off Jarvis's list, still in the app's archive."""
    await _owned_or_404(session, public_id)
    try:
        await archive_chat(session, PLUGIN_ID, public_id)
    except PluginConversationError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc


@router.get("/conversations/{public_id}", response_model=ConversationOut)
async def conversation(
    public_id: str, session: AsyncSession = Depends(get_session)
) -> ConversationOut:
    """A topic, chat or agent by public id, so the page can open a search hit."""
    ref = await find_conversation(session, public_id)
    if ref is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    return ConversationOut(**asdict(ref))


@router.get("/sessions/{public_id}/history", response_model=list[HistoryLine])
async def history(
    public_id: str, limit: int = 60, session: AsyncSession = Depends(get_session)
) -> list[HistoryLine]:
    chat = await _owned_or_404(session, public_id)
    lines = await recent_chat_messages(session, chat.id, limit=max(1, min(limit, 200)))
    return [HistoryLine(role=line.role, content=line.content) for line in lines]


async def _open_session(
    browser: WebSocket, resume: str | None
) -> tuple[websockets.ClientConnection, ConversationRef, Relay] | None:
    """Connect to Voice Live and configure the session; tell the page and return None on failure."""
    async with SessionLocal() as session:
        settings = await load_settings(session)
        try:
            auth = await resolve_speech_service_auth(session)
        except Exception as exc:  # SpeechAuthError, or the Azure CLI failing
            await _fail(browser, str(exc))
            return None
        chat, resumed = await sessions.open_session(session, resume)
        recent = await recent_conversations(session, limit=8, exclude_chat_id=chat.id)
        lines = await sessions.previous_lines(session, chat, resumed, _HISTORY_IN_PROMPT)
        servers = await tool_servers(session)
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
        await sessions.close_session(chat)
        return None
    text = instructions(settings, recent, lines, servers, resumed=resumed)
    config = session_config(settings, text, language)
    await upstream.send(json.dumps({"type": "session.update", "session": config}))
    ready = {
        "type": "jarvis.ready",
        "chat": asdict(chat),
        "resumed": resumed,
        "engine": settings.engine,
    }
    await browser.send_text(json.dumps(ready))
    if settings.engine == "chat":
        relay: Relay = ChatVoiceRelay(
            browser,
            upstream,
            chat,
            config["turn_detection"],
            auth=auth,
            voice=settings.voice,
            language=language,
        )
    else:
        relay = Relay(browser, upstream, chat, config["turn_detection"])
    return upstream, chat, relay


async def _fail(browser: WebSocket, message: str) -> None:
    await browser.send_text(json.dumps({"type": "error", "error": {"message": message}}))
    await browser.close()


@router.websocket("/live")
async def live(browser: WebSocket, session: str | None = None) -> None:
    """One voice session; ``session`` resumes one of Jarvis's chats."""
    await browser.accept()
    opened = await _open_session(browser, session)
    if opened is None:
        return
    upstream, chat, relay = opened
    try:
        await relay.run()
    except WebSocketDisconnect:
        pass
    finally:
        await upstream.close()
        with contextlib.suppress(Exception):
            await browser.close()
        await sessions.close_session(chat)
