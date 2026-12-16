"""Wake word: the files the page needs to hear "Hey Jarvis" by itself.

Detection runs in the browser (openWakeWord's ONNX models on onnxruntime-web),
so nothing is heard by the server until the wake word starts a session. The
server only fetches those files once, from their upstream releases, keeps them
in the app's data folder and serves them to the page. They are not shipped
with the plugin: openWakeWord's pretrained models are CC BY-NC-SA 4.0.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from pathlib import Path

import httpx

from precursor.plugin_api import get_settings

logger = logging.getLogger(__name__)

_OWW = "https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/"
ORT_VERSION = "1.31.1"
_ORT = f"https://cdn.jsdelivr.net/npm/onnxruntime-web@{ORT_VERSION}/dist/"


@dataclass(frozen=True)
class WakeWord:
    #: What the user says.
    phrase: str
    #: What the assistant is then called: the wake word fixes the name.
    name: str
    #: The model's file.
    model: str


#: The wake words a pretrained model exists for, by setting value.
WAKE_WORDS: dict[str, WakeWord] = {
    "hey_jarvis": WakeWord("Hey Jarvis", "Jarvis", "hey_jarvis_v0.1.onnx"),
    "alexa": WakeWord("Alexa", "Alexa", "alexa_v0.1.onnx"),
    "hey_mycroft": WakeWord("Hey Mycroft", "Mycroft", "hey_mycroft_v0.1.onnx"),
    "hey_rhasspy": WakeWord("Hey Rhasspy", "Rhasspy", "hey_rhasspy_v0.1.onnx"),
}

#: Every file the page may ask for, and where it comes from.
FILES: dict[str, str] = {
    "melspectrogram.onnx": _OWW + "melspectrogram.onnx",
    "embedding_model.onnx": _OWW + "embedding_model.onnx",
    **{w.model: _OWW + w.model for w in WAKE_WORDS.values()},
    "ort.wasm.bundle.min.mjs": _ORT + "ort.wasm.bundle.min.mjs",
    "ort-wasm-simd-threaded.mjs": _ORT + "ort-wasm-simd-threaded.mjs",
    "ort-wasm-simd-threaded.wasm": _ORT + "ort-wasm-simd-threaded.wasm",
}

MEDIA_TYPES = {
    ".mjs": "text/javascript",
    ".wasm": "application/wasm",
    ".onnx": "application/octet-stream",
}

_locks: dict[str, asyncio.Lock] = {}


class UnknownFile(KeyError):
    """A file the page may not ask for."""


def cache_dir() -> Path:
    return Path(get_settings().data_dir) / "plugins" / "jarvis" / "wakeword"


async def fetch(name: str) -> Path:
    """The cached copy of `name`, downloaded first if it is missing."""
    url = FILES.get(name)
    if url is None:
        raise UnknownFile(name)
    path = cache_dir() / name
    if path.exists():
        return path
    async with _locks.setdefault(name, asyncio.Lock()):
        if path.exists():
            return path
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(path.suffix + ".part")
        logger.info("Jarvis wake word: downloading %s", url)
        async with (
            httpx.AsyncClient(follow_redirects=True, timeout=120) as client,
            client.stream("GET", url) as response,
        ):
            response.raise_for_status()
            with part.open("wb") as out:
                async for chunk in response.aiter_bytes():
                    out.write(chunk)
        part.replace(path)
    return path


def media_type(name: str) -> str:
    return MEDIA_TYPES.get(Path(name).suffix, "application/octet-stream")
