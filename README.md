# precursor-jarvis

Jarvis, a spoken assistant for [Precursor](https://github.com/lrivallain/precursor),
on Azure Voice Live.

- **Talk, don't type.** Click the orb and speak; Jarvis answers aloud with an
  Azure HD voice. Turn detection, noise suppression and echo cancellation run
  in Voice Live, so Jarvis doesn't hear itself, and you can cut it off.
- **Sessions.** Each conversation is a session, kept as a regular chat and
  listed in the sidebar (current, past), named from what was said; resume one
  and Jarvis picks up where you left off. A new session is reminded of the
  last one and of what you worked on recently. A session where nothing was
  said is dropped. The section shows it in the app's own chat view: Jarvis's
  lines and yours are named (with the orb's mark), Precursor's answers,
  canvases, tool calls and approvals are there too, and what is being said or
  worked on shows above the composer. Typed text goes to Jarvis while a
  session is live.
- **Keeps going in the background.** Leave the Jarvis section and the
  conversation goes on: the same orb, small, which you can drag anywhere, shows
  what Jarvis is doing. Its wave follows the voice, an arc turns while Jarvis
  works and it greys out while paused. Hover either orb for the action that
  fits (pause, resume, cut Jarvis off); click the small one to go back. The
  section's icon, the orb's wave, turns too while a session is live.
- **Voice commands.** "Stop" cuts Jarvis off, "pause" / "reprends" stop and
  restart listening, "nouvelle discussion" starts a new session and "fin de
  session" hangs up. Clicking the orb while live pauses too.
- **Uses your tools.** Jarvis knows which tool servers Precursor has (Microsoft
  365 through WorkIQ, home automation, web search, GitHub...) and hands any
  request needing live data or an action to Precursor's assistant, which runs
  them in the session's chat; it shows as a card while it works.
- **Knows your work.** It searches your topics, chats, agents, canvases and
  live sessions with Precursor IQ, reads a conversation or a meeting's digest
  before talking about it, puts an existing canvas back on screen instead of
  redrawing it, and keeps links to what it talks about in the session.
- **Hands off.** Ask it to dig into something and it starts a topic, chat or
  agent with a proper brief, or sends a follow-up to one that exists; the
  conversation shows up as a link.
- **Shows, too.** When seeing helps (figures, steps, a comparison) it draws a
  small HTML canvas next to its answer, kept in the session chat's canvases.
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
