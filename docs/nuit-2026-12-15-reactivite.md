# Nuit du 15 au 16/12/2026 : rendre Jarvis rapide et efficace

Tout est sur la branche `proto/chat-engine` du plugin. Côté Precursor, deux
accroches locales sont sur la branche `claude/jarvis-voice-turn-hooks`, non
poussée, dans le worktree de 9011.

## Ce qui a été fait

1. **Moteur hybride** (réglage « Qui répond »). Le modèle vocal temps réel
   reste devant : il répond tout de suite à ce qu'il sait et accuse réception
   des demandes. Une demande qui a besoin de tes outils devient un tour du
   chat de la session, avec son modèle, ses outils et ses approbations. Ce
   tour est lu phrase par phrase au fil de l'écriture, avec la même voix.
   - La demande transmise garde tes mots exacts, parce que le modèle vocal
     avait transformé « D4s v7 » en « E4-8s v7 ».
   - La réponse attend que tu aies fini ta phrase, et s'efface si tu enchaînes
     sur autre chose.
   - Dans le fil, on lit : « Vous, à Jarvis », « Jarvis », puis
     « Jarvis → Precursor » et « Precursor ».
2. **Lu d'avance à l'ouverture d'une session.** Ce sont les trois usages les
   plus fréquents dans la base :
   - l'agenda d'aujourd'hui et de demain, par lecture directe WorkIQ
     (`fetch /me/calendarView`, ~2 s contre ~16 s via `workiq.ask`) ;
   - les mails non lus récents ;
   - la météo du lieu réglé (Open-Meteo).

   Ces données sont données au modèle vocal, qui y répond en moins d'une
   seconde. Si elles arrivent après l'ouverture, elles lui sont envoyées
   ensuite.
3. **Serveurs d'outils préchauffés** à l'ouverture. Les serveurs lourds
   (navigateur automatisé, cmd-runner, drawio, kanban) sont ignorés pour la
   voix (réglage).
4. **Modèle des tours vocaux** (réglage). Banc d'essai sur trois questions :
   `gpt-5-mini` (effort low) est le plus rapide et le plus concis. Viennent
   ensuite `claude-haiku-5.5` et `claude-opus-5-5-fast`, puis le défaut (Opus).
5. **Réponses orales courtes.** Pour une liste, Jarvis donne le nombre et les
   deux ou trois principaux éléments. Au-delà d'environ 700 caractères lus, la
   suite reste à l'écran.
6. **Nom de l'assistant** (réglage) : libellés, consignes, prompt du chat. Le
   plugin reste « Jarvis ».

## Mesures (9011, voix simulée ou texte tapé)

Les durées vont de la fin de la phrase (ou de l'envoi) au premier son :

| Demande | Avant | Maintenant |
| --- | --- | --- |
| « Tu m'entends ? », petite conversation | ~1,2 s | **0,4-0,5 s** |
| Ma première réunion demain | 27-32 s | **0,4-0,7 s** |
| Mails non lus | 10 s (délégué) | **0,4-0,6 s** |
| Météo à Lyon | 5-8 s (délégué) | **0,5-0,75 s** |
| Requête outillée, serveurs chauds (relance météo, VM Azure) | 20-60 s | accusé **0,4-0,5 s**, réponse **4-6 s** ; VM Azure plus longue, avec plusieurs aller-retours d'outils |
| Ouverture de session | ~4-5 s | **0,8-1,9 s** |

Juste après un redémarrage de l'app, la première délégation reste plus lente
(~9 s) le temps que les serveurs se connectent.


## PR à faire côté Precursor

1. **plugin_api : suivre le texte d'un tour lancé par le plugin.** Il s'agit de
   l'accroche `turn.TEXT_LISTENER`, à exposer proprement, par exemple
   `ask_assistant(..., on_text=...)` ou une variante en flux. Les moteurs hybride
   et chat en ont besoin.
2. **plugin_api : choisir les serveurs d'un tour** (accroche
   `turn.SKIP_SERVERS`), par exemple `ask_assistant(..., skip_servers=...)` ou
   une liste blanche.
3. **plugin_api : lire une ressource WorkIQ sans tour de modèle**, pour remplacer
   l'appel direct au client MCP fait par `prefetch.py`. Par exemple un
   `call_tool(server, name, args)` limité et documenté.
4. Déjà en cours : #642 (`ask_assistant(kind=)`, PR ouverte) et #643 (ne plus
   attendre les serveurs MCP en panne, issue à accepter).

Côté plugin, à pousser une fois ces PR mergées : rebaser `proto/chat-engine`
sur ces API, passer « hybride » en moteur par défaut, et ajouter ce qui manque
pour une publication (scrubber `bench/common.py`).

## Limites connues

- Au tout début d'une prise de parole de Jarvis, la barrière anti-écho reste
  fermée 300 ms. Une phrase commencée à cet instant précis peut perdre ses
  premiers mots. C'est atténué : la réponse attend que tu aies fini ta phrase.
- Le titre automatique d'une session utilise le modèle par défaut de l'app
  (Opus), parfois limité en débit. C'est sans effet sur la conversation.
- Les questions sur les mails déjà lus, ou au-delà de demain, passent par une
  délégation (4-6 s).
