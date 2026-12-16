"""The wake word's files, served to the page from the app's data folder."""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, status
from fastapi.responses import FileResponse

from precursor_jarvis import wakeword

router = APIRouter(prefix="/api/jarvis/wakeword", tags=["jarvis"])


@router.get("/files/{name}", response_class=FileResponse)
async def wake_file(name: str) -> FileResponse:
    """One of the detector's files (the ONNX runtime, the models), fetched once."""
    try:
        path = await wakeword.fetch(name)
    except wakeword.UnknownFile:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown file") from None
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Download failed: {exc}") from exc
    # Versioned upstream files: the browser may keep them.
    return FileResponse(
        path,
        media_type=wakeword.media_type(name),
        headers={"Cache-Control": "public, max-age=604800"},
    )
