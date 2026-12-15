# precursor-jarvis

Jarvis, a spoken assistant for [Precursor](https://github.com/lrivallain/precursor),
on Azure Voice Live.

- **Talk, don't type.** Click the orb and speak; Jarvis answers aloud with an
  Azure HD voice. Turn detection, noise suppression and echo cancellation run
  in Voice Live, so Jarvis doesn't hear itself, and you can cut it off.
- **Remembers.** Every exchange is stored in a regular "Jarvis" chat, and the
  last ones (plus what you worked on recently) seed each new session.
- **Knows your work.** It searches your topics, chats and agents with
  Precursor IQ (the hits show up as clickable sources) and reads a
  conversation before talking about it.
- **Hands off.** Ask it to dig into something and it starts a topic, chat or
  agent with a proper brief, or sends a follow-up to one that exists; the
  conversation shows up as a link.
- **Shows, too.** When seeing helps (figures, steps, a comparison) it draws a
  small HTML canvas next to its answer, kept in the Jarvis chat's canvases.
- **Suggests where to go next**, as buttons, when its answer offers options;
  a click says it for you.

## Requirements

- A Precursor host whose `precursor.plugin_api` has the conversation and Speech
  helpers (`ensure_chat`, `resolve_speech_service_auth`, `search_hits`,
  `write_html_canvas`, …): host `main` after the "plugins can own
  conversations" and "plugins can read, continue and illustrate conversations"
  changes.
- An Azure AI Speech (or Foundry) resource in Settings → Speech-to-text, with a
  custom-domain endpoint. With the Azure CLI sign-in, the account needs the
  *Cognitive Services User* role on it.

## Settings (Settings → Plugins → Jarvis)

| Field | Default |
| --- | --- |
| Model | `gpt-realtime` (also `gpt-realtime-mini`, `microsoft-realtime-flash-1`, `azure-realtime`, …) |
| Voice | `fr-FR-Vivienne:DragonHDLatestNeural` |
| Language | the Speech dictation language |
| End-of-turn silence | 500 ms |
| Extra instructions | empty |

## Develop

```
cd web && npm ci && npm run build   # builds into src/precursor_jarvis/web
uv run pytest
```

`bench/` holds the Voice Live latency spike that led to this design.
