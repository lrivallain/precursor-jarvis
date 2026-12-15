"""The Voice Live session Jarvis runs: its instructions, voice, turn detection and tools."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from precursor.plugin_api import ChatLine, ConversationRef
from precursor_jarvis.config import JarvisSettings
from precursor_jarvis.tools import TOOLS

CHAT_TITLE = "Jarvis"

# The chat's system prompt, so a follow-up typed in the chat itself stays in
# character. Re-applied on every session.
CHAT_PROMPT = """\
You are Jarvis, the user's voice assistant inside Precursor. Your replies are \
usually read aloud: short natural sentences, no markdown, lists, links or \
identifiers. Answer in the user's language, warm and direct."""

INSTRUCTIONS = """\
Tu es Jarvis, l'assistant vocal de l'utilisateur dans Precursor (son espace de \
travail : topics, chats, agents). Tes réponses sont dites à voix haute.

Parle, n'écris pas :
- Réponds dans la langue de l'utilisateur, en phrases courtes et naturelles : \
deux ou trois en général, davantage seulement si on te le demande.
- Jamais de markdown, de listes, d'URL, d'identifiants ou de longs nombres.
- Ton chaleureux, direct, un peu pince-sans-rire, comme un bon chef de cabinet. \
Pas de formule creuse, ne répète pas la question.
- Une seule question de clarification, et seulement si c'est nécessaire.

Outils :
- search_precursor quand la réponse dépend du contenu de l'utilisateur \
(conversations, notes, décisions passées). Dis brièvement que tu cherches.
- recent_conversations pour savoir sur quoi il travaille en ce moment.
- start_conversation quand un sujet mérite d'être creusé : un topic pour un \
sujet durable, un chat pour une question ponctuelle, un agent pour une tâche à \
exécuter. Propose-le, et lance-le quand l'utilisateur est d'accord. Écris le \
brief comme pour un collègue qui n'a pas entendu la conversation.
Si tu ne sais pas, dis-le."""


def instructions(
    settings: JarvisSettings,
    recent: Sequence[ConversationRef],
    history: Sequence[ChatLine],
) -> str:
    parts = [INSTRUCTIONS]
    if settings.extra_instructions.strip():
        parts.append("Consignes de l'utilisateur :\n" + settings.extra_instructions.strip())
    if recent:
        listed = "\n".join(f"- {ref.kind} « {ref.title} »" for ref in recent)
        parts.append("Ce sur quoi l'utilisateur a travaillé récemment :\n" + listed)
    if history:
        said = "\n".join(
            f"{'Utilisateur' if line.role == 'user' else 'Jarvis'} : {line.content[:400]}"
            for line in history
        )
        parts.append("Fin de vos échanges précédents (pour la continuité) :\n" + said)
    return "\n\n".join(parts)


def voice(name: str) -> dict[str, Any]:
    """Azure voices carry a locale (`fr-FR-…`); the native realtime ones are bare names."""
    if "-" in name:
        return {"name": name, "type": "azure-standard", "temperature": 0.8}
    return {"name": name, "type": "azure-realtime-native"}


def session_config(settings: JarvisSettings, text: str, language: str) -> dict[str, Any]:
    languages = sorted({language.split("-")[0].lower(), "en"}) if language else ["fr", "en"]
    return {
        "modalities": ["text", "audio"],
        "instructions": text,
        "voice": voice(settings.voice),
        "input_audio_sampling_rate": 24000,
        "input_audio_format": "pcm16",
        "output_audio_format": "pcm16",
        "input_audio_noise_reduction": {"type": "azure_deep_noise_suppression"},
        "input_audio_echo_cancellation": {"type": "server_echo_cancellation"},
        "turn_detection": {
            "type": "azure_semantic_vad_multilingual",
            "silence_duration_ms": settings.silence_ms,
            "remove_filler_words": True,
            "languages": languages,
            "interrupt_response": True,
            "auto_truncate": True,
        },
        "input_audio_transcription": {"model": "azure-speech", "language": language or "fr-FR"},
        "tools": TOOLS,
        "tool_choice": "auto",
    }
