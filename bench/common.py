"""Shared bits of the Voice Live spike: auth and the WebSocket URL.

Throwaway code (not part of Precursor). Uses the Azure CLI sign-in, like the
app's Speech settings, against a Speech resource (VL_HOST).
"""

from __future__ import annotations

import os

from precursor.backend.services.azure_cli import COGNITIVE_SERVICES_RESOURCE, AzureCliTokenProvider

HOST = os.environ.get("VL_HOST", "your-speech-resource.cognitiveservices.azure.com")
TENANT = os.environ.get("VL_TENANT", "")
API_VERSION = os.environ.get("VL_API_VERSION", "2026-04-10")

_tokens = AzureCliTokenProvider(TENANT, COGNITIVE_SERVICES_RESOURCE)


async def token() -> str:
    return await _tokens()


def url(model: str) -> str:
    return f"wss://{HOST}/voice-live/realtime?api-version={API_VERSION}&model={model}"
