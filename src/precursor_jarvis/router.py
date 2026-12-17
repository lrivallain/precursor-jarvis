"""Jarvis's API: its status, its recent lines, and the live voice WebSocket."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
from collections.abc import Callable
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
    recent_conversations,
    rename_chat,
    resolve_speech_service_auth,
    tool_servers,
)
from precursor_jarvis import compat, prefetch, sessions, voices
from precursor_jarvis.chat_voice import ChatVoiceRelay, HybridRelay, streams_turns
from precursor_jarvis.config import (
    PLUGIN_ID,
    REALTIME_MODELS,
    SettingsReadOnly,
    load_settings,
    save_setting,
    skipped_servers,
)
from precursor_jarvis.relay import Relay, voice_live_url
from precursor_jarvis.schemas import (
    Choice,
    ConversationOut,
    HistoryLine,
    JarvisOptions,
    JarvisStatus,
    ListenModeIn,
    SessionOut,
    SessionRename,
    VoiceOut,
    WakeWordOut,
)
from precursor_jarvis.session import instructions, session_config
from precursor_jarvis.wakeword import WAKE_WORDS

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
        ready=problem is None,
        problem=problem,
        model=settings.model,
        voice=settings.voice,
        assistant_name=settings.assistant_name,
        listen_mode=settings.listen_mode,
        wake_word=settings.wake_word,
        wake_phrase=WAKE_WORDS[settings.wake_word].phrase if settings.wake_word else "",
        tones=settings.tones,
    )


@router.get("/options", response_model=JarvisOptions)
async def jarvis_options(session: AsyncSession = Depends(get_session)) -> JarvisOptions:
    found: list[voices.Voice] = []
    language, problem = "", None
    try:
        auth = await resolve_speech_service_auth(session)
        language = auth.language
        found = await voices.list_voices(auth)
    except Exception as exc:  # Speech not set up, signed out, or the list unreachable
        problem = str(exc) or type(exc).__name__
    return JarvisOptions(
        realtime_models=[Choice(value=v, label=label) for v, label in REALTIME_MODELS],
        languages=[Choice(value=v, label=label) for v, label in voices.languages(found)],
        voices=[
            VoiceOut(name=v.name, label=v.label, locale=v.locale, gender=v.gender, hd=v.hd)
            for v in found
        ],
        native_voices=list(voices.NATIVE_VOICES),
        speech_language=language,
        problem=problem,
        wake_words=[
            WakeWordOut(value=k, phrase=w.phrase, name=w.name) for k, w in WAKE_WORDS.items()
        ],
    )


@router.put("/listen-mode", status_code=status.HTTP_204_NO_CONTENT)
async def set_listen_mode(body: ListenModeIn, session: AsyncSession = Depends(get_session)) -> None:
    """The mode picked next to the orb, kept for the next sessions."""
    try:
        await save_setting(session, "listen_mode", body.listen_mode)
    except SettingsReadOnly as exc:
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Precursor can't save it") from exc


@router.get("/sessions", response_model=list[SessionOut])
async def list_sessions(
    limit: int = 50, session: AsyncSession = Depends(get_session)
) -> list[SessionOut]:
    """Jarvis's voice sessions, most recent first."""
    found = await sessions.listed(session, max(1, min(limit, 200)))
    return [
        SessionOut(
            chat=ConversationOut(**asdict(item.conversation)),
            created_at=item.created_at,
            updated_at=item.updated_at,
            owned=item.owned,
        )
        for item in found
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
    chat = await sessions.owned(session, public_id) or await find_conversation(session, public_id)
    if chat is None or chat.kind not in ("topic", "chat"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found")
    lines = await sessions.lines(session, chat, max(1, min(limit, 200)))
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
        chat, resumed = await sessions.open_session(session, resume, settings.assistant_name)
        await sessions.use_model(session, chat, settings.chat_model)
        recent = await recent_conversations(
            session, limit=8, exclude_chat_id=compat.chat_id_of(chat)
        )
        lines = await sessions.previous_lines(session, chat, resumed, _HISTORY_IN_PROMPT)
        servers = await tool_servers(session)
    language = settings.language or auth.language
    # Read the agenda while Voice Live connects; a session never waits long for it.
    reading = asyncio.create_task(prefetch.BRIEFING.load(compat.reads_in(chat), settings.preloads))
    _background.add(warming := asyncio.create_task(prefetch.warm_tools(skipped_servers(settings))))
    warming.add_done_callback(_background.discard)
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
    try:
        # Already read (cached) or quick: in the first instructions; else sent later.
        agenda = await asyncio.wait_for(asyncio.shield(reading), timeout=1)
    except TimeoutError:
        agenda = prefetch.BRIEFING.text
    text = instructions(
        settings, recent, lines, servers, resumed=resumed, known=prefetch.context_block(agenda)
    )
    config = session_config(settings, text, language)
    await upstream.send(json.dumps({"type": "session.update", "session": config}))
    ready = {
        "type": "jarvis.ready",
        "chat": asdict(chat),
        "resumed": resumed,
        "engine": settings.engine,
    }
    await browser.send_text(json.dumps(ready))
    if settings.engine != "chat":
        # What was read too late for the first instructions, and fresher reads
        # as the session goes on, reach the realtime model when they change.
        def later(agenda: str) -> str:
            return instructions(
                settings,
                recent,
                lines,
                servers,
                resumed=resumed,
                known=prefetch.context_block(agenda),
            )

        briefing = _keep_briefed(upstream, reading, later, agenda)
        _background.add(late := asyncio.create_task(briefing))
        late.add_done_callback(_background.discard)
    engine = settings.engine
    if engine != "realtime" and not streams_turns():
        logger.warning(
            "Jarvis: this Precursor can't stream a turn's text; using the realtime engine"
        )
        engine = "realtime"
    if engine == "hybrid":
        relay: Relay = HybridRelay(
            browser,
            upstream,
            chat,
            config["turn_detection"],
            auth=auth,
            voice=settings.voice,
            language=language,
            servers=frozenset(s.name for s in servers if s.name not in skipped_servers(settings)),
        )
    elif engine == "chat":
        relay = ChatVoiceRelay(
            browser,
            upstream,
            chat,
            config["turn_detection"],
            auth=auth,
            voice=settings.voice,
            language=language,
            servers=frozenset(s.name for s in servers if s.name not in skipped_servers(settings)),
        )
    else:
        relay = Relay(browser, upstream, chat, config["turn_detection"])
    # The session's delegated turns run on the voice model, one turn at a time:
    # a topic's or chat's own model is never changed (#657).
    relay.model = relay.tools.model = sessions.model_selection(settings.chat_model)
    relay.name = settings.assistant_name
    relay.greeting = settings.greeting
    return upstream, chat, relay


#: Work a session starts and doesn't wait for (warming the tool servers).
_background: set[asyncio.Task[None]] = set()


async def _keep_briefed(
    upstream: websockets.ClientConnection,
    reading: asyncio.Task[str],
    build: Callable[[str], str],
    sent: str,
) -> None:
    """Give the realtime model what is read ahead whenever it changes: the first
    read if it came after the session started, then a fresh one every
    ``prefetch.TTL_SECONDS`` while the session lasts."""
    with contextlib.suppress(Exception):
        latest = await reading
        while upstream.close_code is None:
            if latest and latest != sent:
                update = {"type": "session.update", "session": {"instructions": build(latest)}}
                await upstream.send(json.dumps(update))
                sent = latest
            await asyncio.sleep(prefetch.TTL_SECONDS + 5)  # past the cache, so a real read
            if upstream.close_code is not None:
                break  # the session ended while waiting: no read for nobody
            latest = await prefetch.BRIEFING.load()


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
