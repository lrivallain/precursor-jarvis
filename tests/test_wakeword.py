"""The wake word names the assistant; its files are a fixed list, fetched once."""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest

from precursor_jarvis import wakeword
from precursor_jarvis.config import JarvisSettings


def test_a_wake_word_names_the_assistant() -> None:
    assert JarvisSettings(assistant_name="Keops", wake_word="hey_jarvis").assistant_name == "Jarvis"
    assert JarvisSettings(assistant_name="Keops", wake_word="alexa").assistant_name == "Alexa"
    assert JarvisSettings(assistant_name="Keops").assistant_name == "Keops"


def test_every_wake_word_has_its_model_in_the_served_files() -> None:
    for word in wakeword.WAKE_WORDS.values():
        assert word.model in wakeword.FILES
    assert {"melspectrogram.onnx", "embedding_model.onnx", "ort-wasm-simd-threaded.wasm"} <= set(
        wakeword.FILES
    )


async def test_only_listed_files_are_served() -> None:
    with pytest.raises(wakeword.UnknownFile):
        await wakeword.fetch("../precursor.db")


async def test_a_cached_file_is_not_downloaded_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(wakeword, "cache_dir", lambda: tmp_path)
    (tmp_path / "melspectrogram.onnx").write_bytes(b"model")

    def no_network(*args: object, **kwargs: object) -> None:
        raise AssertionError("downloaded again")

    monkeypatch.setattr(httpx, "AsyncClient", no_network)
    assert (await wakeword.fetch("melspectrogram.onnx")).read_bytes() == b"model"


def test_media_types_let_the_browser_run_them() -> None:
    assert wakeword.media_type("ort-wasm-simd-threaded.wasm") == "application/wasm"
    assert wakeword.media_type("ort.wasm.bundle.min.mjs") == "text/javascript"
