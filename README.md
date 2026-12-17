# precursor-jarvis

**Talk to [Precursor](https://github.com/lrivallain/precursor).** Jarvis is a
voice assistant plugin: you speak, it answers aloud, and anything that needs
your tools (Microsoft 365, GitHub, web search, home automation…) is handed to
Precursor's own assistant and read back to you.

It runs on [Azure AI Voice Live](https://learn.microsoft.com/azure/ai-services/speech-service/voice-live)
for low-latency speech in, speech out, and keeps every conversation as a
regular Precursor chat or topic.

## Highlights

- **Fast spoken answers.** About a second to first audio for what it knows;
  delegated work is read out as Precursor writes it.
- **Uses your tools and your work.** Searches your topics, chats, canvases and
  meetings, reads ahead your agenda and mails when a session opens, and asks
  Precursor for live data or actions.
- **Answers approvals by voice.** When Precursor waits for your OK, Jarvis reads
  the request out; say yes or no, or use the buttons.
- **Talk anywhere.** A session can live in any topic or chat ("Discuter avec
  Jarvis" in the composer), or in Jarvis's own section. A floating orb follows
  you around the app.
- **Hands-free when you want it.** Optional wake word ("Hey Jarvis"), detected
  in the browser: nothing leaves the page before the word is heard.
- **Three listening modes.** Speakers (no echo), headset (interrupt by voice),
  push to talk (hold Space or the orb).

## Requirements

- **Precursor**, recent `main` (December 2026 or later): Jarvis relies on the
  plugin API additions for conversations, voice turns, approvals, composer
  actions and overlays. On an older host, the newer features turn themselves
  off.
- **An Azure AI Speech (or Foundry) resource** with a custom-domain endpoint,
  configured in Precursor under *Settings → Speech-to-text*. With the Azure CLI
  sign-in, your account needs the *Cognitive Services User* role on it.
- A browser with microphone access (Edge, Chrome, Safari; desktop or mobile).

## Install

From Precursor: *Settings → Plugins*, install `precursor-jarvis` (or the
repository link), then restart. Or from a terminal, into Precursor's own
environment:

```bash
uv pip install precursor-jarvis
```

Then open the **Jarvis** section and click the orb.

## Documentation

- [Using Jarvis](docs/usage.md): sessions, the voice dock, listening modes,
  voice commands, wake word, sounds.
- [Configuration](docs/configuration.md): every setting, response strategies,
  read ahead.
- [Development](docs/development.md): building, testing, releasing, how it is
  put together.

## Privacy

- Audio goes to **your** Azure Speech resource only, while a session is open.
- The wake word runs **in the page** (openWakeWord models on onnxruntime-web).
  The server downloads the runtime and models once (about 16 MB) and serves
  them; no audio is sent anywhere before the word is detected.
- openWakeWord's pretrained models are licensed CC BY-NC-SA 4.0 (non-commercial
  use). They are not shipped with this package; they are fetched from their
  upstream release when you turn the wake word on.

## License

[MIT](LICENSE).
