"""The session Jarvis would run: French, short spoken answers, Azure turn detection and echo cancellation."""

from __future__ import annotations

INSTRUCTIONS = (
    "Tu es Jarvis, l'assistant vocal de l'utilisateur dans Precursor. Tes réponses sont dites "
    "à voix haute : phrases courtes et naturelles, deux ou trois en général, sans listes, sans "
    "markdown, sans lire d'URL ni d'identifiants. Réponds dans la langue de l'utilisateur. "
    "Ton ton est chaleureux, direct, un peu pince-sans-rire, comme un bon chef de cabinet."
)

HD_VOICE = "fr-FR-Vivienne:DragonHDLatestNeural"


def voice_for(model: str, override: str = "") -> dict:
    if override:
        kind = "azure-realtime-native" if ":" not in override and "-" not in override else "azure-standard"
        return {"name": override, "type": kind}
    if model == "azure-realtime":
        return {"name": "denise", "type": "azure-realtime-native"}
    return {"name": HD_VOICE, "type": "azure-standard", "temperature": 0.8}


def session(model: str, voice: str = "", tools: list[dict] | None = None) -> dict:
    body: dict = {
        "modalities": ["text", "audio"],
        "instructions": INSTRUCTIONS,
        "voice": voice_for(model, voice),
        "input_audio_sampling_rate": 24000,
        "input_audio_format": "pcm16",
        "output_audio_format": "pcm16",
        "input_audio_noise_reduction": {"type": "azure_deep_noise_suppression"},
        "input_audio_echo_cancellation": {"type": "server_echo_cancellation"},
        "turn_detection": {
            "type": "azure_semantic_vad_multilingual",
            "silence_duration_ms": 500,
            "remove_filler_words": True,
            "languages": ["fr", "en"],
            "interrupt_response": True,
            "auto_truncate": True,
        },
        "input_audio_transcription": {"model": "azure-speech", "language": "fr-FR"},
    }
    if tools:
        body["tools"] = tools
        body["tool_choice"] = "auto"
    return body
