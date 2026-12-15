"""The message kinds Jarvis stores its session's lines under.

The chat view names their speaker with the label and icon the frontend
registers for them (``web/src/messageKinds.ts``); the model still reads each
line by its role.
"""

from __future__ import annotations

#: What Jarvis said aloud, and what it put in the conversation (visuals, links).
VOICE = "jarvis.voice"
#: What the user said aloud.
HEARD = "jarvis.heard"
#: A request Jarvis handed to Precursor's assistant (hybrid engine).
DELEGATED = "jarvis.delegated"
