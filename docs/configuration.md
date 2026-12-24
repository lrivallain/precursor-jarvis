# Configuration

Everything is in Precursor under **Settings → Jarvis** (the tab takes the
assistant's name), saved with the panel's *Save* button.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Nom de l'assistant | `Jarvis` | What it is called, in the sidebar, the messages and the composer button. Fixed by the wake word when one is set. |
| Mot d'activation | off | *Hey Jarvis*, *Alexa*, *Hey Mycroft* or *Hey Rhasspy*; see [Using Jarvis](usage.md#wake-word). |
| Message d'accueil | empty | What it says when the wake word wakes it; empty, a word or two of its own. |
| Sons | on, volume 0.3 | Tones for wake, listen, pause and end. The volume is kept per browser. |
| Stratégie de réponse | Realtime | Who answers; see below. |
| Modèle Realtime | GPT Realtime 1.5 | Voice Live's realtime model: GPT Realtime 1.5, GPT Realtime mini, Microsoft Realtime Flash 1… A setting still on `gpt-realtime`, which Azure retires on 2 March 2027, uses `gpt-realtime-1.5`. |
| Modèle du chat | the app's default | The model of the turns handed to Precursor (provider, model, reasoning effort). A fast one keeps spoken answers quick. |
| Langue | the Speech language | The language you speak, among those the resource's voices speak. |
| Voix | `fr-FR-Vivienne:DragonHDLatestNeural` | An Azure voice of that language (HD voices included), or the realtime model's own voices with the Realtime strategy. |
| Silence de fin de phrase | 500 ms | How long a silence ends your turn: lower answers faster, higher cuts you off less. |
| Consignes supplémentaires | empty | Appended to the assistant's instructions. |
| Lectures d'avance | agenda (today and tomorrow), latest mails | What is read when a session opens; see below. |

The listening mode is chosen next to the orb, live, and kept for the next
sessions. One more setting has no field: `voice_skip_servers`, the tool servers
voice turns leave out because a spoken request rarely needs them and a turn
would wait for them (`playwright,playwright-pinned,cmd-runner,drawio,kanban.board`).

## Response strategies

- **Realtime** (default): Voice Live's realtime model hears, thinks and speaks.
  For live data or actions it asks Precursor's assistant, waits and says the
  answer in its own words.
- **Hybrid**: the realtime model stays up front and answers what it can at
  once; a request needing your tools becomes a turn of the session's chat,
  read out sentence by sentence as it is written, in the same voice. About
  half a second to first audio for what it knows, a few seconds for delegated
  work.
- **Chat**: Voice Live only listens; every utterance is a turn of the session's
  chat, read out. Simplest, slowest to first audio.

Hybrid and Chat need a host that streams a headless turn's text; without it,
Jarvis falls back to Realtime.

## Read ahead

When a session opens, Jarvis makes the reads you chose and warms your tool
servers, so the most common questions are answered without a tool call. Reads
are direct, read-only tool calls (no model turn), kept ten minutes.

- **Built in**, through WorkIQ on Microsoft Graph: agenda (today, today and
  tomorrow, the week), unread mails (latest, important), Teams messages, Planner
  tasks, recent or shared files.
- **Your own**: a request in words ("the PRs waiting for my review"), turned
  once into a read-only tool call and tried before it is added.

Each read runs at every session, in the morning only, or when a meeting is less
than an hour away. Their order is their priority: past about 2,500 words, the
last ones are cut. The settings page measures each read and suggests new ones
from what you often ask out loud.

## Azure

Jarvis uses the Speech resource Precursor is set up with (*Settings →
Speech-to-text*): a custom-domain endpoint (`https://<name>.cognitiveservices.azure.com`),
with a key or the Azure CLI sign-in. With the sign-in, give your account the
*Cognitive Services User* role on the resource. Voice Live is billed by that
resource.
