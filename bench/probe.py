"""Which models answer on this resource? Opens a session per model and prints what comes back."""

from __future__ import annotations

import asyncio
import json
import sys

import websockets

from common import token, url

MODELS = sys.argv[1:] or [
    "gpt-realtime",
    "gpt-realtime-mini",
    "gpt-realtime-2.1-mini",
    "azure-realtime",
    "microsoft-realtime-flash-1",
    "gpt-4.1-mini",
    "gpt-4.1",
]


async def probe(model: str, bearer: str) -> None:
    try:
        async with websockets.connect(
            url(model), additional_headers={"Authorization": f"Bearer {bearer}"}, open_timeout=15
        ) as ws:
            first = json.loads(await asyncio.wait_for(ws.recv(), 15))
            detail = first.get("error") or first.get("session", {}).get("model") or ""
            print(f"{model:30} {first['type']:20} {detail}")
    except Exception as exc:  # noqa: BLE001 - a probe reports everything
        print(f"{model:30} FAILED {type(exc).__name__}: {str(exc)[:160]}")


async def main() -> None:
    bearer = await token()
    for model in MODELS:
        await probe(model, bearer)


asyncio.run(main())
