"""Spike page: talk to Voice Live from the browser through a local relay.

The browser streams microphone PCM16 (24 kHz) over a WebSocket; this relay
opens the Voice Live session with the Azure CLI token (the browser never sees
it), sends the session configuration, then passes events both ways untouched.
Run: uvicorn relay:app --port 9012
"""

from __future__ import annotations

import asyncio
import contextlib
import json
from pathlib import Path

import websockets
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse

from common import token, url
from session_config import session

app = FastAPI()
PAGE = Path(__file__).with_name("index.html")


@app.get("/")
async def index() -> HTMLResponse:
    return HTMLResponse(PAGE.read_text(encoding="utf-8"))


@app.websocket("/ws")
async def relay(browser: WebSocket, model: str = "gpt-realtime", voice: str = "") -> None:
    await browser.accept()
    try:
        bearer = await token()
        upstream = await websockets.connect(
            url(model), additional_headers={"Authorization": f"Bearer {bearer}"}, max_size=None
        )
    except Exception as exc:  # noqa: BLE001 - surfaced to the page
        await browser.send_text(json.dumps({"type": "error", "error": {"message": f"connect: {exc}"}}))
        await browser.close()
        return
    await upstream.send(json.dumps({"type": "session.update", "session": session(model, voice)}))

    async def down() -> None:
        async for message in upstream:
            await browser.send_text(message if isinstance(message, str) else message.decode())

    async def up() -> None:
        while True:
            await upstream.send(await browser.receive_text())

    tasks = [asyncio.create_task(down()), asyncio.create_task(up())]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    except WebSocketDisconnect:
        pass
    finally:
        for task in tasks:
            task.cancel()
        await upstream.close()
        with contextlib.suppress(Exception):
            await browser.close()
