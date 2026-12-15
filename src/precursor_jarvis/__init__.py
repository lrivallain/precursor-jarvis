"""Jarvis: a spoken assistant for Precursor.

The browser streams the microphone to this plugin's WebSocket, which relays it
to an Azure Voice Live session (speech in, a realtime model, speech out, with
server-side turn detection and echo cancellation). The exchange is kept as an
ordinary Precursor chat, and Jarvis can search the user's content and hand a
subject over to a new topic, chat or agent.
"""

from __future__ import annotations

from precursor_jarvis.config import PLUGIN_ID
from precursor_jarvis.plugin import register

__all__ = ["PLUGIN_ID", "register"]
