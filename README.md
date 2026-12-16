# precursor-jarvis

Jarvis, a spoken assistant for [Precursor](https://github.com/lrivallain/precursor),
on Azure Voice Live.

- **Talk, don't type.** Click the orb and speak; Jarvis answers aloud with an
  Azure HD voice. Turn detection and noise suppression run in Voice Live.
  Three listening modes: **speakers** (default) shuts the microphone while
  Jarvis is heard and a moment after, so it never answers its own voice, and
  Space or the orb cuts it off; **headset** keeps the microphone open, your
  voice cuts Jarvis off and the page keeps out an echo predicted from what is
  played; **push to talk** listens only while Space or the orb is held, for a
  shared office.
- **Sessions.** Each conversation is a session, kept as a regular chat and
  listed in the sidebar (current, past), named from what was said; resume one
  and Jarvis picks up where you left off. A new session is reminded of the
  last one and of what you worked on recently. A session where nothing was
  said is dropped. The section shows it in the app's own chat view: Jarvis's
  lines and yours are named (with the orb's mark), Precursor's answers,
  canvases, tool calls and approvals are there too. Above the composer sits
  the voice dock: the orb (click, or hold to talk), what is happening in plain
  words, the actions that fit (interrupt, pause, open the session in Chats,
  end; resume or start one when idle), the listening mode, and what is being
  said or worked on. Typed text goes to Jarvis while a session is live.
- **Approvals by voice.** When Precursor stops to ask the user's approval
  (a gated tool, or its own `request_approval`), Jarvis reads the request out
  ("Precursor demande ton accord pour : …, risque faible. Tu confirmes ?") and
  the dock shows it with Approve and Refuse; a spoken yes or no
  (`answer_approval`) or a button records it, and the rest of the turn is read
  out as it is written. Needs a Precursor with the approvals plugin API (#653).
- **A quick action.** "Nouvelle session vocale" in the app's floating quick
  actions opens the section and starts talking (#652).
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
| Realtime model | `gpt-realtime`, picked from a list |
| Language | the Speech dictation language, picked from the languages the Speech resource's voices speak |
| Voice | `fr-FR-Vivienne:DragonHDLatestNeural`, picked among the language's voices (and the realtime model's own voices with the realtime strategy) |
| End-of-turn silence | 500 ms |
| Listening mode (picked next to the orb, live) | speakers (half-duplex); headset (voice cuts Jarvis off); push to talk (hold Space or the orb) |
| Extra instructions | empty |
| Assistant name | `Jarvis` (what it is called and says it is; the plugin stays "Jarvis") |
| Response strategy | realtime; see [Engines](#engines) |
| Chat model | the app's default; or a provider, model and reasoning effort picked from the app's lists |
| Tool servers left out of voice turns | `playwright,playwright-pinned,cmd-runner,drawio,kanban.board` |

## Engines

- **Realtime** (default): Voice Live's realtime model hears, thinks and speaks;
  for live data or actions it asks Precursor's assistant (`ask_precursor`),
  waits for the reply and says it in its own words.
- **Hybrid** (prototype): the realtime model stays up front and answers what it
  can at once, including what was read ahead; a request needing the user's
  tools becomes a turn of the session chat (its model, tools, approvals), read
  out sentence by sentence as it is written, in the same voice. The realtime
  model then knows what was answered. First audio: ~0.5 s for what it knows,
  ~4 to 6 s for a delegation with warm tool servers.
- **Chat model** (prototype): Voice Live only listens; every utterance is a
  turn of the session chat, read out. Simplest, slowest to first audio (~3 s).

The two prototypes need a hook not yet in Precursor (a headless turn's text as
it streams); without it Jarvis falls back to the realtime engine.

**Read ahead.** When a session opens, Jarvis makes the reads chosen in its
settings and warms the user's tool servers, so the most asked questions are
answered without a tool. The reads are direct, read-only tool calls (no model
turn), kept ten minutes:

- built in, through WorkIQ's `fetch` on Microsoft Graph: agenda (today, today
  and tomorrow, the week), unread mails (latest, important), Teams messages,
  Planner tasks, files used lately or shared with the user;
- the user's own: a request in words ("the PRs waiting for my review") that the
  chat model turns once into a read-only call, tried before it is added.

Each read is made at every session, in the morning only, or when a meeting is
less than an hour away. Their order is their priority: past 2,500 words the
last ones are cut. The settings page measures each read (words, seconds) and
suggests reads from requests the user often makes out loud; the voice can add
or remove one too (`manage_preloads`). Custom reads, suggestions and voice
changes need a Precursor whose `tool_servers` tells read-only tools and whose
`plugin_api` has `write_plugin_settings`.

## Develop

```
cd web && npm ci && npm run build   # builds into src/precursor_jarvis/web
uv run pytest
```

`bench/` holds the Voice Live latency spike that led to this design.
