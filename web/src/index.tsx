/**
 * Jarvis — the frontend half of the `precursor-jarvis` plugin. Importing the
 * bundle registers the section and its settings page.
 */

import * as host from "@precursor/host";
import { registerSection, registerSettingsPage } from "@precursor/host";
import { Volume2 } from "lucide-react";
import { JarvisIcon, JarvisMark } from "./JarvisIcon";
import { JARVIS_TONE, JarvisAvatar, MicBadge, PrecursorBadge } from "./kindIcons";
import { JarvisMain } from "./JarvisMain";
import { JarvisSidebar } from "./JarvisSidebar";
import { JarvisStrip, sendToJarvis } from "./JarvisStrip";
import { jarvis } from "./jarvisStore";
import { DELEGATED, HEARD, VOICE } from "./kinds";
import { DEFAULT_NAME, assistantName, sectionLabels } from "./names";
import { JarvisSettingsPage } from "./SettingsPage";
import { MiniOrb } from "./MiniOrb";
import { PLUGIN_ID } from "./ids";
import { ReadAloud, hasWords } from "./readAloud";
import { readingsApi } from "./api";
import { installStyles } from "./styles";

installStyles();

registerSection({
  id: PLUGIN_ID,
  ...sectionLabels(DEFAULT_NAME),
  icon: JarvisIcon,
  colors: {
    icon: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    activeCard: "border-violet-500/60 bg-violet-500/10",
    hoverCard: "hover:border-violet-500/50 hover:bg-violet-500/5",
    primaryBtn:
      "bg-violet-500/15 text-violet-700 hover:bg-violet-500/25 dark:text-violet-300 border border-violet-500/30",
    accentText: "text-violet-600 dark:text-violet-400",
    activeTab: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    hoverTab: "hover:bg-violet-500/10 hover:text-violet-600 dark:hover:text-violet-400",
  },
  accent: { light: "#7c3aed", dark: "#a78bfa" },
  Sidebar: JarvisSidebar,
  Main: JarvisMain,
});

registerSettingsPage({
  id: PLUGIN_ID,
  label: DEFAULT_NAME,
  icon: JarvisIcon,
  Component: JarvisSettingsPage,
});

// Newer than HOST_API_VERSION 2, so read off the namespace and called only if
// present: a named import of an export an older host lacks would stop the
// whole bundle from loading. Without them Jarvis stops with its section (no
// overlay), keeps its own transcript (no ChatView) and its lines read as the
// assistant's (no message kinds).
host.registerOverlay?.({ id: PLUGIN_ID, Component: MiniOrb });
// A tile in the floating quick actions (#652): talk from anywhere. A session
// already live is shown rather than replaced.
host.registerQuickAction?.({
  id: PLUGIN_ID,
  label: "Nouvelle session vocale",
  icon: JarvisIcon,
  colors: ["#a78bfa", "#7c3aed"],
  run: (overlayHost) => {
    overlayHost.openSection(PLUGIN_ID);
    if (!jarvis.isLive) void jarvis.start(null);
  },
});
/** Who said a session's lines, under the assistant's current name. */
function registerKinds(name: string): void {
  // avatar, tone, badge and replyBadge: the bubbles' corner icon and edge (#647);
  // an older host ignores them.
  host.registerMessageKind?.(VOICE, { label: name, icon: JarvisMark, avatar: JarvisAvatar, tone: JARVIS_TONE });
  host.registerMessageKind?.(HEARD, { label: `Vous, à ${name}`, avatar: "user", badge: MicBadge });
  host.registerMessageKind?.(DELEGATED, {
    label: `${name} → Precursor`,
    icon: JarvisMark,
    avatar: JarvisAvatar,
    tone: JARVIS_TONE,
    badge: PrecursorBadge,
    // Precursor's answer is read out by Jarvis.
    replyBadge: JarvisAvatar,
  });
}
/**
 * The section and settings page under the assistant's name (#666): the rail,
 * home card, palette, tab and Settings follow in every tab. An older host has
 * no update calls and keeps "Jarvis".
 */
function nameSection(name: string): void {
  host.updateSection?.(PLUGIN_ID, sectionLabels(name));
  host.updateSettingsPage?.(PLUGIN_ID, { label: name });
}
let named = "";
const applyName = () => {
  const name = assistantName(jarvis.getSnapshot().status);
  if (name === named) return;
  named = name;
  registerKinds(name);
  nameSection(name);
};
applyName();
jarvis.subscribe(applyName);
// "Discuter avec Jarvis" in every topic's and chat's composer (#656): a voice
// session in that conversation, with its content (#657). Registered again when
// the session or the name changes, so its label and visibility follow.
const talkHere = () => {
  const name = assistantName(jarvis.getSnapshot().status);
  host.registerComposerPlugin?.({
    id: PLUGIN_ID,
    Strip: JarvisStrip,
    onSend: sendToJarvis,
    actions: [
      {
        id: "talk",
        label: `Discuter avec ${name}`,
        icon: JarvisMark,
        visible: (conversation) => conversation.publicId !== jarvis.getSnapshot().live,
        run: (conversation) => jarvis.talkIn({ kind: conversation.kind, publicId: conversation.publicId }),
      },
    ],
  });
};
let talkKey = "";
const refreshTalk = () => {
  const { live, status } = jarvis.getSnapshot();
  const key = `${live}|${assistantName(status)}`;
  if (key !== talkKey) {
    talkKey = key;
    talkHere();
  }
};
refreshTalk();
jarvis.subscribe(refreshTalk);
// "Lire avec Jarvis" on every reply (#682): read aloud in the assistant's
// voice, no session needed. Hidden while a voice session is on, so the two
// never talk over each other; a session that starts stops the reading.
// Registered again when the name, the session or the reading changes, so the
// label, visibility and pressed button follow.
const reader = new ReadAloud(readingsApi.create);
const readHere = () => {
  const name = assistantName(jarvis.getSnapshot().status);
  host.registerMessageAction?.({
    id: `${PLUGIN_ID}.read-aloud`,
    label: `Lire avec ${name}`,
    icon: Volume2,
    visible: (message) => !voiceOn() && message.role === "assistant" && hasWords(message.content),
    active: (message) => reader.playing === message.publicId,
    // Not awaited: a second click must reach it to stop the reading.
    run: (message) => void reader.toggle(message),
  });
};
const voiceOn = () => jarvis.getSnapshot().phase !== "idle";
let readKey = "";
const refreshRead = () => {
  if (voiceOn() && reader.playing) reader.stop();
  const key = `${voiceOn()}|${assistantName(jarvis.getSnapshot().status)}|${reader.playing}`;
  if (key !== readKey) {
    readKey = key;
    readHere();
  }
};
refreshRead();
jarvis.subscribe(refreshRead);
reader.subscribe(refreshRead);
