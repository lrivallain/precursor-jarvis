"""Entry point Precursor calls to wire Jarvis in."""

from __future__ import annotations

from precursor.plugin_api import PluginRegistry
from precursor_jarvis.config import PLUGIN_ID
from precursor_jarvis.preload_router import router as preload_router
from precursor_jarvis.reading_router import router as reading_router
from precursor_jarvis.router import router
from precursor_jarvis.wakeword_router import router as wakeword_router


def register(registry: PluginRegistry) -> None:
    registry.add_router(router)
    registry.add_router(preload_router)
    registry.add_router(wakeword_router)
    registry.add_router(reading_router)
    registry.add_section(id=PLUGIN_ID, title="Jarvis", order=90)
    registry.add_settings_page(title="Jarvis", order=90)
