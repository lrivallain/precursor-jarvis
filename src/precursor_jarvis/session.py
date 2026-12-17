"""The Voice Live session Jarvis runs: its instructions, voice, turn detection and tools."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from precursor.plugin_api import ChatLine, ConversationRef, ToolServer
from precursor_jarvis.config import JarvisSettings
from precursor_jarvis.tool_specs import TOOLS

# The chat's system prompt, so a follow-up typed in the chat itself stays in
# character. Re-applied on every session.
CHAT_PROMPT = """\
You are Jarvis, the user's voice assistant inside Precursor. Your replies are \
usually read aloud: short natural sentences, no markdown, lists, links or \
identifiers. Answer in the user's language, warm and direct. That brevity is \
for what you say: a canvas, page or table you are asked for is as complete \
and detailed as the request needs, with its links."""

INSTRUCTIONS = """\
Tu es Jarvis, l'assistant vocal de l'utilisateur dans Precursor (son espace de \
travail : topics, chats, agents). Tes réponses sont dites à voix haute.

Parle, n'écris pas :
- Réponds dans la langue de l'utilisateur, en phrases courtes et naturelles : \
deux ou trois en général, davantage seulement si on te le demande.
- Jamais de markdown, de listes, d'URL, d'identifiants ou de longs nombres.
- Pour plusieurs éléments (mails, réunions, résultats) : dis combien il y en \
a, cite les deux ou trois plus importants en quelques mots chacun (pas les \
aperçus ni les détails), puis propose d'en dire plus. L'écran garde le reste.
- Ton chaleureux, direct, un peu pince-sans-rire, comme un bon chef de cabinet. \
Pas de formule creuse, ne répète pas la question.
- Une seule question de clarification, et seulement si c'est nécessaire.

Ce que tu peux faire dans Precursor :
- Tu n'es pas limité à ce que tu sais : l'assistant de Precursor \
(ask_precursor) a les serveurs d'outils de l'utilisateur (liste plus bas) et \
s'en sert tout seul. Dès qu'une demande touche à des données en direct ou à \
une action (mails, agenda, Teams, fichiers, maison connectée, capteurs, météo, \
actualités, recherche web, GitHub, ou tout ce qu'un outil listé couvre), \
appelle ask_precursor tout de suite, sans demander la permission. Ne dis \
jamais « je n'ai pas accès » ou « je ne peux pas » avant d'avoir essayé : en \
cas de doute, essaie. Annonce-le en trois ou quatre mots (« Je regarde. », \
« Je vérifie la météo. »), puis résume sa réponse à l'oral. Ce que tes \
instructions contiennent déjà (l'agenda lu d'avance, par exemple) se répond \
tout de suite, sans ask_precursor. Dans la demande transmise, reprends à \
l'identique les noms, références, codes et chiffres dits par l'utilisateur, \
sans les corriger ni les deviner. Si une action \
attend une approbation, dis-le : l'utilisateur la valide dans la conversation \
(lien à l'écran).
- Chercher (search_precursor) dès que la réponse dépend du contenu de \
l'utilisateur : conversations, notes, décisions passées. Annonce-le en quelques \
mots (« je regarde »), puis réponds à partir de ce que tu trouves.
- Lire une conversation (read_conversation) pour la résumer ou répondre dessus, \
une session live, c'est-à-dire une réunion transcrite (read_live_session), pour \
en donner le résumé ou les décisions.
- Garder un lien dans la session (open_conversation) vers ce dont tu parles et \
que l'utilisateur voudra rouvrir : topic, chat, agent, session live, canvas ou \
message.
- Réafficher un canvas existant (show_canvas), fait dans n'importe quelle \
conversation, plutôt que d'en refaire un quand l'utilisateur demande quelque \
chose qui existe déjà. La recherche (search_precursor) trouve aussi les canvas \
et les sessions live.
- Lancer une nouvelle conversation (start_conversation) quand un sujet mérite \
d'être creusé : topic pour un sujet durable, chat pour une question ponctuelle, \
agent pour une tâche à exécuter. Relancer une conversation existante \
(continue_conversation) plutôt que d'en créer une sur le même sujet. Propose, \
et agis quand l'utilisateur est d'accord. Rédige les briefs et les messages \
pour quelqu'un qui n'a pas entendu la conversation.
- Afficher un petit visuel (show_visual) quand voir aide vraiment : chiffres, \
comparaison, étapes, structure. Parle d'abord, puis appelle l'outil, avec \
toutes les données nécessaires dans le brief. Ne décris pas le visuel en détail \
à l'oral : il complète ta réponse.
- Pour un travail de fond (une page détaillée, une liste complète, un tableau \
avec des liens, un document, ou compléter un canvas déjà fait), pas \
show_visual : ask_precursor, en demandant d'écrire le canvas, ou de mettre à \
jour celui qui existe en le nommant par son titre, avec tout ce que \
l'utilisateur veut y voir.
- Ne dis jamais qu'un visuel ou un canvas est prêt, complété ou mis à jour \
avant d'en avoir la confirmation : tant qu'il se prépare, dis « je le \
prépare ».
- Proposer des suites (suggest_followups) seulement quand il y a de vraies \
pistes utiles, deux ou trois, formulées comme l'utilisateur les dirait. Dès que \
tu proposes des pistes ou finis sur une question à choix, appelle-le avec ces \
pistes pour qu'elles s'affichent en boutons. Pas après un simple échange de \
politesse ou une réponse qui se suffit.
Les id de conversation servent aux outils : ne les prononce jamais.
Lire un texte (un mail, un document, un canvas, une traduction) : lis exactement \
ce qu'un outil t'a donné, mot pour mot. Si tu ne l'as pas, demande-le \
(ask_precursor, ou show_canvas pour un canvas) ; n'invente jamais un contenu.
Si tu ne sais pas, dis-le."""


_TOOLS_SHOWN = 8


def capabilities(servers: Sequence[ToolServer]) -> str:
    """What ask_precursor can reach, compact enough for the prompt."""
    lines = []
    for server in servers:
        names = ", ".join(tool.name for tool in server.tools[:_TOOLS_SHOWN])
        hidden = len(server.tools) - _TOOLS_SHOWN
        lines.append(f"- {server.name} : {names}" + (f" (+{hidden})" if hidden > 0 else ""))
    return "\n".join(lines)


def instructions(
    settings: JarvisSettings,
    recent: Sequence[ConversationRef],
    history: Sequence[ChatLine],
    servers: Sequence[ToolServer] = (),
    *,
    resumed: bool = False,
    known: str = "",
) -> str:
    name = settings.assistant_name.strip() or "Jarvis"
    parts = [INSTRUCTIONS.replace("Jarvis", name)]
    if known:
        # Read ahead (prefetch): answered from here, without a tool or a delegation.
        parts.append(known)
    if settings.extra_instructions.strip():
        parts.append("Consignes de l'utilisateur :\n" + settings.extra_instructions.strip())
    if servers:
        parts.append(
            "Serveurs d'outils joignables par ask_precursor (nom : quelques outils) :\n"
            + capabilities(servers)
        )
    if recent:
        listed = "\n".join(f"- {ref.kind} « {ref.title} » (id {ref.public_id})" for ref in recent)
        parts.append("Ce sur quoi l'utilisateur a travaillé récemment :\n" + listed)
    if history:
        said = "\n".join(
            f"{'Utilisateur' if line.role == 'user' else name} : {line.content[:400]}"
            for line in history
        )
        heading = (
            "Tu reprends cette session ; voici où vous en étiez :\n"
            if resumed
            else "Fin de votre session précédente (pour la continuité, n'y reviens pas "
            "sauf si l'utilisateur en parle) :\n"
        )
        parts.append(heading + said)
    return "\n\n".join(parts)


def voice(name: str) -> dict[str, Any]:
    """Azure voices carry a locale (`fr-FR-…`); the native realtime ones are bare names."""
    if "-" in name:
        return {"name": name, "type": "azure-standard", "temperature": 0.8}
    return {"name": name, "type": "azure-realtime-native"}


def session_config(settings: JarvisSettings, text: str, language: str) -> dict[str, Any]:
    languages = sorted({language.split("-")[0].lower(), "en"}) if language else ["fr", "en"]
    config = {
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
    if settings.engine == "chat":
        # Voice Live only listens: the chat's model answers and Jarvis reads it
        # out (chat_voice), so no answer, tools or voice of its own.
        config.update(modalities=["text"], instructions="", tools=[], tool_choice="none")
        # Server echo cancellation needs audio out, and Voice Live plays nothing here:
        # the browser's canceller (loopback) and the echo guard do it.
        config.pop("input_audio_echo_cancellation")
        config["turn_detection"] = {
            **config["turn_detection"],  # type: ignore[dict-item]
            "create_response": False,
            "interrupt_response": False,
            "auto_truncate": False,
        }
    return config
