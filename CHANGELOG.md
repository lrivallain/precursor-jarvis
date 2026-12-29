# Changelog

All notable changes to `precursor-jarvis` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
the project uses CalVer (`YYYY.M.MICRO`; see [Development](docs/development.md#releasing)).

## [Unreleased]

## [2026.12.4] - 2026-12-29

### Changed

- The wake word no longer listens as soon as a page loads: every page opens
  with it paused, and the ear button (or the floating orb) starts it on demand.
  The pause is no longer remembered in the browser.

## [2026.12.3] - 2026-12-24

### Changed

- The realtime model is now `gpt-realtime-1.5`. Azure Voice Live retires
  `gpt-realtime` (2025-08-28) on 2 March 2027; a setting still on it, or on one
  of its global and data zone names, uses its replacement from this version on,
  rather than when Azure switches it.

## [2026.12.2] - 2026-12-18

### Added

- *Lire avec Jarvis* on every model reply, in any topic or chat: reads it aloud
  in Jarvis's voice and language without a voice session, first sentence first,
  code and canvases left out. A second click stops it; it is hidden while a
  voice session is on. Needs Precursor 2026.12.12 or later (message actions,
  lrivallain/precursor#682).

## [2026.12.1] - 2026-12-17

### Fixed

- Asked to read or translate a text (a mail…), Precursor put it in a canvas and
  the assistant, which never saw the canvas, read out a text it made up. A text
  to read now comes in Precursor's reply, the words of any canvas a reply or
  `show_canvas` shows go to the voice model, and it is told to read texts word
  for word and never make one up.

## [2026.12.0] - 2026-12-17

First public release.

### Added

- Voice sessions on Azure AI Voice Live, in Jarvis's section or any topic or
  chat, kept as regular conversations, named from what was said.
- Realtime, hybrid and chat response strategies; Precursor's assistant handles
  anything needing your tools, and its answer is read out.
- Read ahead (agenda, mails, Teams, Planner, files, your own requests).
- Approvals read out and answered by voice or from the dock.
- Speakers, headset and push-to-talk listening modes; voice commands.
- Wake word in the browser (openWakeWord), greeting, tones with a volume tuner.
- Floating orb, quick action, composer button, one session across windows.

[Unreleased]: https://github.com/lrivallain/precursor-jarvis/compare/v2026.12.4...HEAD
[2026.12.4]: https://github.com/lrivallain/precursor-jarvis/compare/v2026.12.3...v2026.12.4
[2026.12.3]: https://github.com/lrivallain/precursor-jarvis/compare/v2026.12.2...v2026.12.3
[2026.12.2]: https://github.com/lrivallain/precursor-jarvis/compare/v2026.12.1...v2026.12.2
[2026.12.1]: https://github.com/lrivallain/precursor-jarvis/compare/v2026.12.0...v2026.12.1
[2026.12.0]: https://github.com/lrivallain/precursor-jarvis/releases/tag/v2026.12.0
