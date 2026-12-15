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


class HistoryLine(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class SessionOut(BaseModel):
    chat: ConversationOut
    created_at: datetime
    updated_at: datetime


class SessionRename(BaseModel):
    title: str
