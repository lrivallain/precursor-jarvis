/**
 * Jarvis — the frontend half of the `precursor-jarvis` plugin. Importing the
 * bundle registers the section and its settings page.
 */

import { AudioWaveform } from "lucide-react";
import * as host from "@precursor/host";
import { registerSection, registerSettingsPage } from "@precursor/host";
import type { OverlayPlugin } from "@precursor/host";
import { JarvisMain } from "./JarvisMain";
import { JarvisSidebar } from "./JarvisSidebar";
import { JarvisSettingsPage } from "./SettingsPage";
import { MiniOrb } from "./MiniOrb";
import { PLUGIN_ID } from "./ids";
import { installStyles } from "./styles";

installStyles();

registerSection({
  id: PLUGIN_ID,
  label: "Jarvis",
  icon: AudioWaveform,
  description: "Talk it through out loud; Jarvis searches your work and starts topics, chats or agents.",
  openLabel: "Talk to Jarvis",
  keywords: "jarvis voice assistant speech talk vocal",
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
  label: "Jarvis",
  icon: AudioWaveform,
  Component: JarvisSettingsPage,
});

// Hosts older than the overlays API have no `registerOverlay`: Jarvis then
// stops with its section, as before. A namespace import keeps that a runtime
// check instead of a module link error.
const registerOverlay = (host as { registerOverlay?: (overlay: OverlayPlugin) => void }).registerOverlay;
registerOverlay?.({ id: PLUGIN_ID, Component: MiniOrb });
