"""The settings page's view of the reads made ahead: the catalogue, a measure of
the chosen reads, a request turned into a read, and suggestions."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from precursor.plugin_api import get_session
from precursor_jarvis.config import Preload
from precursor_jarvis.prefetch import MAX_WORDS, Briefing
from precursor_jarvis.preload_drafts import (
    Draft,
    DraftError,
    attempt,
    draft,
    latest_chat_id,
    suggestions,
)
from precursor_jarvis.preload_sources import SOURCES

router = APIRouter(prefix="/api/jarvis/preloads", tags=["jarvis"])


class ScopeOut(BaseModel):
    value: str
    label: str


class SourceOut(BaseModel):
    kind: str
    label: str
    scopes: list[ScopeOut]


class Catalogue(BaseModel):
    sources: list[SourceOut]
    max_words: int


class StatOut(BaseModel):
    words: int
    seconds: float
    error: str | None = None
    cut: bool = False


class Measure(BaseModel):
    stats: dict[str, StatOut]
    words: int


class MeasureIn(BaseModel):
    preloads: list[Preload]


class DraftIn(BaseModel):
    request: str = Field(min_length=1, max_length=300)


class TryIn(BaseModel):
    label: str = ""
    server: str
    tool: str
    arguments: dict[str, object] = Field(default_factory=dict)


class DraftOut(BaseModel):
    label: str
    server: str
    tool: str
    arguments: dict[str, object]
    preview: str
    words: int
    seconds: float
    error: str | None = None


class SuggestionOut(BaseModel):
    request: str
    count: int
    why: str


def _out(found: Draft) -> DraftOut:
    return DraftOut(**found.__dict__)


@router.get("/catalogue", response_model=Catalogue)
async def catalogue() -> Catalogue:
    return Catalogue(
        sources=[
            SourceOut(
                kind=kind,
                label=source.label,
                scopes=[ScopeOut(value=k, label=s.label) for k, s in source.scopes.items()],
            )
            for kind, source in SOURCES.items()
        ],
        max_words=MAX_WORDS,
    )


@router.post("/measure", response_model=Measure)
async def measure(body: MeasureIn, session: AsyncSession = Depends(get_session)) -> Measure:
    """Read the given reads now (every one, whatever its "when"), for their size and time."""
    try:
        chat_id = await latest_chat_id(session)
    except DraftError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    briefing = Briefing(chat_id=chat_id)
    everything = [p.model_copy(update={"when": "open"}) for p in body.preloads]
    text = await briefing.load(preloads=everything)
    return Measure(
        stats={
            key: StatOut(words=s.words, seconds=s.seconds, error=s.error, cut=s.cut)
            for key, s in briefing.stats.items()
        },
        words=len(text.split()),
    )


@router.post("/draft", response_model=DraftOut)
async def make_draft(body: DraftIn, session: AsyncSession = Depends(get_session)) -> DraftOut:
    try:
        return _out(await draft(session, body.request))
    except DraftError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc


@router.post("/try", response_model=DraftOut)
async def try_read(body: TryIn, session: AsyncSession = Depends(get_session)) -> DraftOut:
    found = Draft(
        body.label or f"{body.server}.{body.tool}", body.server, body.tool, dict(body.arguments)
    )
    try:
        return _out(await attempt(session, found))
    except DraftError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc


@router.get("/suggestions", response_model=list[SuggestionOut])
async def list_suggestions(session: AsyncSession = Depends(get_session)) -> list[SuggestionOut]:
    try:
        return [SuggestionOut(**s.__dict__) for s in await suggestions(session)]
    except DraftError:
        return []
