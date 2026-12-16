"""Shapes of the Jarvis endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class ConversationOut(BaseModel):
    kind: Literal["topic", "chat", "agent"]
    id: int
    public_id: str
    title: str
    url: str


class JarvisStatus(BaseModel):
    #: Whether a Voice Live session can be opened (Azure Speech is set up).
    ready: bool
    #: Why not, in words for the user.
    problem: str | None = None
    model: str
    voice: str
    #: What the assistant is called (a setting; the plugin stays "Jarvis").
    assistant_name: str = "Jarvis"
    #: How the page's microphone listens (``config.JarvisSettings.listen_mode``).
    listen_mode: Literal["headset", "speakers", "push_to_talk"] = "speakers"


class Choice(BaseModel):
    value: str
    label: str


class VoiceOut(BaseModel):
    name: str
    label: str
    locale: str
    gender: str
    hd: bool


class JarvisOptions(BaseModel):
    """What the settings page offers in its lists."""

    realtime_models: list[Choice]
    languages: list[Choice]
    voices: list[VoiceOut]
    #: The realtime models' own voices, in every language (realtime engine only).
    native_voices: list[str]
    #: The Speech settings' language, used when Jarvis's own is empty.
    speech_language: str = ""
    #: Why the Azure voices couldn't be read, in words for the user.
    problem: str | None = None


class ListenModeIn(BaseModel):
    listen_mode: Literal["headset", "speakers", "push_to_talk"]


class HistoryLine(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class SessionOut(BaseModel):
    chat: ConversationOut
    created_at: datetime
    updated_at: datetime
    #: One of Jarvis's own chats; else a topic or chat of the user's where it spoke.
    owned: bool = True


class SessionRename(BaseModel):
    title: str
