# Voice Live spike (throwaway, not part of Precursor)

Measures Azure Voice Live on a Speech resource (VL_HOST)
(`your-speech-resource`, Azure CLI sign-in) and gives a page to talk to it.

- `probe.py`: which models open a session (all 7 tried did, 2026-12-15).
- `make_question.py` + `bench.py`: a spoken French question streamed in real
  time, timings per model.
- `relay.py` + `index.html` (`run.ps1`, http://localhost:9012): talk from the
  browser; the relay holds the token and passes events through.

Session: French instructions, `azure_semantic_vad_multilingual` (500 ms),
`server_echo_cancellation`, `azure_deep_noise_suppression`, HD voice
`fr-FR-Vivienne:DragonHDLatestNeural` (or `azure-realtime` native voices).

## First audio after the user stops speaking (one run, q2, 2026-12-15)

| Model | First audio | Whole answer |
| --- | --- | --- |
| microsoft-realtime-flash-1 | ~1.2 s | 3.3 s |
| gpt-realtime | ~1.2 s | 5.6 s |
| azure-realtime | ~1.4 s | 6.1 s |
| gpt-realtime-2.1-mini | ~1.7 s | 6.0 s |
| gpt-4.1-mini | ~1.8 s | 5.6 s |
| gpt-realtime-mini | ~2.2 s | 4.7 s |

About 0.75 s of it is turn detection (silence 500 ms + classification).
Seen: a pause after "Bonjour Jarvis." ends the turn early.
