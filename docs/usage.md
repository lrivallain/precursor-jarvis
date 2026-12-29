# Using Jarvis

## Start talking

- **In the Jarvis section:** click the orb (or *Nouvelle session vocale*). Each
  session is kept as a chat and listed in the sidebar; pick a past one and click
  *Reprendre* to continue where you left off. Double-click one of Jarvis's own
  sessions to rename it.
- **In any topic or chat:** the composer's *Discuter avec Jarvis* button starts
  a session in that conversation, with its content; your words and Jarvis's are
  marked in it.
- **From anywhere:** the *Nouvelle session vocale* quick action, or the wake
  word (below).

Only one voice session is open at a time, across all your Precursor windows.

## The voice dock

Above the composer of the conversation you talk in:

- **The orb** follows the voice and shows what Jarvis is doing. Click it to
  pause or resume listening; hover it for the action that fits (pause, resume,
  cut Jarvis off). On a phone the orb carries those actions to save width.
- **Status and buttons:** interrupt, pause/resume, open the session, end it.
- **Listening mode** (next to the orb):

| Mode | Microphone | Interrupt Jarvis |
| --- | --- | --- |
| Speakers (default) | closed while Jarvis speaks, so it never hears itself | Space or the orb |
| Headset | always open | just speak |
| Push to talk | open only while you hold Space or the orb | Space or the orb |

- **Cards** show Precursor at work, approvals to give (*Approuver* /
  *Refuser*), conversations Jarvis opened and suggested follow-ups.

Typed text goes to Jarvis while a session is live. Leave the section and the
session goes on: a small floating orb (draggable) shows it; click it to come
back.

## Voice commands

Said on their own (with or without the assistant's name around them), they act
at once without waiting for the model:

| Command | Phrases (French) |
| --- | --- |
| Stop talking | *stop, arrête, tais-toi, chut, silence, ça suffit* |
| Pause | *pause, mets en pause, attends* |
| Resume | *reprends, on reprend, je suis là* (resuming by voice needs the wake word: a pause closes the microphone) |
| New session | *nouvelle discussion, nouvelle session, on change de sujet* |
| End the session | *fin de session, fin de la session, arrête la session, au revoir, c'est tout pour aujourd'hui* |

## Read a reply aloud

Any model reply, in any topic or chat, has a *Lire avec Jarvis* button (a
speaker, under the name you gave the assistant) in its action bar, next to the
copy buttons. It reads that reply in Jarvis's voice and language, without
opening a voice session: code blocks, tables and canvases are left out, and
the first sentence plays while the rest is still being synthesised.

- Click it again to stop; starting another reply stops the first.
- While a voice session is on, the button is hidden, and starting a session
  stops a reading, so the two never talk over each other.
- It needs Azure Speech set up, like a session. A native voice of the realtime
  models (a bare name such as `alloy`) can't be used outside Voice Live: the
  reading then uses the default HD voice.
- It needs a Precursor with message actions (lrivallain/precursor#682); on an
  older one the button doesn't appear.

## What it can do

Jarvis answers what it knows directly and uses tools for the rest:

- searches your topics, chats, agents, canvases and live sessions, and reads a
  conversation or a meeting's digest before talking about it;
- hands requests that need live data or an action to Precursor's assistant
  (your MCP servers: Microsoft 365, GitHub, web, home…) and reads the answer;
- writes detailed canvases through Precursor (tables, pages, reports), shows
  small visuals itself, and puts an existing canvas back on screen;
- starts a topic, chat or agent with a proper brief, or follows up on one;
- reads approval requests out and records your answer;
- adds or removes a read-ahead on request ("lis-moi mes mails à chaque session").

## Wake word

Turn it on in *Settings → Jarvis → Mot d'activation*: *Hey Jarvis*, *Alexa*,
*Hey Mycroft* or *Hey Rhasspy* (the words a pretrained model exists for; the
word also becomes the assistant's name).

- Said while no session is open, it starts one; said during a pause, it resumes
  it. A short tone plays, then the assistant greets you (*Message d'accueil*, or
  a word or two of its own).
- It is heard in the page only, by one window at a time, and only while the
  window is visible. Until you click somewhere in a freshly opened page, the
  browser keeps audio off; the dock says so.
- Every page opens with it paused: start it with the ear button in the dock, or
  by clicking the floating orb when no session is open, and pause it the same
  way. While it listens, the orb keeps a calm, coloured wave; paused, it turns
  grey.
- Similar-sounding words can trigger it ("Hey Travis"); ordinary speech does
  not.

## Sounds

Short tones say what the screen would: a note when the wake word is heard, two
rising notes when Jarvis listens (session opened or pause ended), falling notes
when it pauses, low notes when the session ends. Turn them off with
*Activer les sons*, and set their volume with *Régler le volume…* (a small
floating panel with a test button per tone; kept per browser).
