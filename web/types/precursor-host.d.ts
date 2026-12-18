/**
 * Ambient types for `@precursor/host`, narrowed to what this plugin imports.
 * Mirrors the host's `frontend/src/host/runtime.ts` at HOST_API_VERSION 2; if a
 * signature here disagrees with the host, the host is right.
 */
declare module "@precursor/host" {
  import type { ComponentType, ReactNode } from "react";

  export const HOST_API_VERSION: number;

  export interface Settings {
    azure_speech_endpoint?: string | null;
  }

  export interface SectionColor {
    icon: string;
    activeCard: string;
    hoverCard: string;
    primaryBtn: string;
    accentText: string;
    activeTab: string;
    hoverTab: string;
  }

  export interface SectionIconProps {
    size?: number;
    className?: string;
  }

  export interface SectionHost {
    segments: string[];
    hash: string;
    navigate: (segments: string[], hash?: string, opts?: { push?: boolean }) => void;
    openTopic: (topicId: number) => void;
    /** Newer than HOST_API_VERSION 2: call as `host.openChat?.(…)`. */
    openChat?: (chatId: number) => void;
    /** Newer than HOST_API_VERSION 2: call as `host.openAgent?.(…)`. */
    openAgent?: (agentId: number) => void;
    openSettings: (pluginPageId?: string) => void;
    setPageTitle?: (title: string | null) => void;
    settings: Settings | null;
  }

  export interface SectionPlugin {
    id: string;
    label: string;
    icon: ComponentType<SectionIconProps>;
    description: string;
    openLabel: string;
    keywords?: string;
    newLabel?: string;
    onNew?: (host: SectionHost) => void;
    colors: SectionColor;
    accent: { light: string; dark: string };
    Provider?: ComponentType<{ host: SectionHost; children: ReactNode }>;
    Sidebar: ComponentType<{ host: SectionHost }>;
    Main: ComponentType<{ host: SectionHost }>;
    Title?: ComponentType<{ host: SectionHost }>;
  }

  export function registerSection(section: SectionPlugin): void;

  export interface SettingsPagePlugin {
    id: string;
    label: string;
    icon: ComponentType<SectionIconProps>;
    Component: ComponentType<Record<string, never>>;
  }

  export function registerSettingsPage(page: SettingsPagePlugin): void;

  /** #666: the section fields a plugin may change after registering it. */
  export type SectionLabels = Pick<SectionPlugin, "label" | "description" | "openLabel" | "keywords" | "newLabel">;
  /** Newer than HOST_API_VERSION 2: may be missing. Fields left out keep their value. */
  export const updateSection: ((id: string, patch: Partial<SectionLabels>) => void) | undefined;
  /** Newer than HOST_API_VERSION 2: may be missing. */
  export const updateSettingsPage: ((id: string, patch: { label?: string }) => void) | undefined;

  export interface PluginSettingsState<T> {
    value: T | null;
    setValue: (next: T) => void;
    save: () => Promise<void>;
    saving: boolean;
    error: string | null;
    dirty: boolean;
    /** #667, newer than HOST_API_VERSION 2: true when the Settings panel's Save saves this page. */
    sharedSave?: boolean;
  }

  export function usePluginSettings<T extends Record<string, unknown>>(
    pluginId: string,
    defaults: T,
  ): PluginSettingsState<T>;

  /** The app around an overlay: which section is on screen, and how to open one. */
  export interface OverlayHost {
    activeSection: string;
    openSection: (id: string) => void;
    /** #663, newer than HOST_API_VERSION 2: call as `host.openTopic?.(…)`. By numeric id. */
    openTopic?: (topicId: number) => void;
    openChat?: (chatId: number) => void;
    openAgent?: (agentId: number) => void;
  }

  export interface OverlayPlugin {
    id: string;
    Component: ComponentType<{ host: OverlayHost }>;
  }

  /** Newer than HOST_API_VERSION 2: may be missing, read it off a namespace import. */
  export const registerOverlay: ((overlay: OverlayPlugin) => void) | undefined;

  /** #652: a tile in the floating quick actions (one per plugin, keyed by its section id). */
  export interface QuickActionPlugin {
    id: string;
    label: string;
    icon: ComponentType<SectionIconProps>;
    /** The glyph's [dark, light] shades. */
    colors?: readonly [string, string];
    run: (host: OverlayHost) => void | Promise<void>;
  }
  /** Newer than HOST_API_VERSION 2: may be missing. Returns an unregister function. */
  export const registerQuickAction: ((action: QuickActionPlugin) => () => void) | undefined;

  /** How a message kind's sender is named in the chat view (#637). */
  export interface MessageKindIconProps {
    size?: number;
    className?: string;
  }
  export interface MessageKindSender {
    label: string;
    icon?: ComponentType<MessageKindIconProps>;
    /** #647: the bubble's corner icon, or core's own for the user or the assistant. */
    avatar?: ComponentType<MessageKindIconProps> | "user" | "assistant";
    /** #647: the bubble edge's colour when the avatar is the kind's own. */
    tone?: string;
    /** #647: a badge at the avatar's bottom right (the channel). */
    badge?: ComponentType<MessageKindIconProps>;
    /** #647: the badge on the assistant's replies to a row of this kind. */
    replyBadge?: ComponentType<MessageKindIconProps>;
  }
  /** Newer than HOST_API_VERSION 2: may be missing. */
  export const registerMessageKind: ((kind: string, sender: MessageKindSender) => void) | undefined;

  /** A chat in the Chats section's own view, for a plugin section (#636). */
  export interface ChatViewProps {
    publicId: string;
    stats?: boolean;
    onArchived?: () => void;
  }
  /** Newer than HOST_API_VERSION 2: may be missing. */
  export const ChatView: ComponentType<ChatViewProps> | undefined;

  export interface SelectOption {
    value: string;
    label: string;
    suffix?: ReactNode;
    disabled?: boolean;
  }

  export interface SelectProps {
    value: string;
    onChange: (value: string) => void;
    options: readonly SelectOption[];
    disabled?: boolean;
    ariaLabel?: string;
    placeholder?: string;
    size?: "sm" | "md";
    fullWidth?: boolean;
    searchable?: boolean;
    align?: "left" | "right";
  }

  /** The app's dropdown; missing on a Precursor older than the preloads branch. */
  export const Select: ComponentType<SelectProps> | undefined;

  /** The conversation a composer belongs to (#636). */
  export interface ComposerConversation {
    kind: "topic" | "chat";
    id: number;
    publicId: string;
  }
  export interface ComposerStripProps {
    conversation: ComposerConversation;
    /** #663: an older host doesn't pass it. */
    host?: OverlayHost;
  }
  /** #656: a button in the composer's toolbar, next to the microphone. */
  export interface ComposerAction {
    id: string;
    label: string;
    icon: ComponentType<{ size?: number; className?: string }>;
    /** #663: `host` is missing on an older host. */
    run: (conversation: ComposerConversation, host?: OverlayHost) => void | Promise<void>;
    visible?: (conversation: ComposerConversation) => boolean;
  }
  export interface ComposerPlugin {
    id: string;
    /** #656: buttons in the composer's toolbar; an older host ignores them. */
    actions?: ComposerAction[];
    /** Above every topic's and chat's composer; null where the plugin has nothing. */
    Strip?: ComponentType<ComposerStripProps>;
    /** Offered typed text first; true when the plugin took it. */
    onSend?: (text: string, conversation: ComposerConversation) => boolean | Promise<boolean>;
  }
  /** Newer than HOST_API_VERSION 2: may be missing. Returns an unregister function. */
  export const registerComposerPlugin: ((plugin: ComposerPlugin) => () => void) | undefined;

  /** #682: the message a message action is offered on. */
  export interface ActionMessage {
    id: number;
    publicId: string;
    role: "user" | "assistant" | "system" | "tool";
    /** A plugin's message kind, or null for a plain turn. */
    kind: string | null;
    /** The raw markdown, as stored. */
    content: string;
    conversation: ComposerConversation;
  }
  /** #682: a button on a message's action bar, after the copy buttons. */
  export interface MessageAction {
    /** Unique across plugins; registering it again replaces the entry. */
    id: string;
    label: string;
    icon: ComponentType<{ size?: number; className?: string }>;
    /** The button ignores clicks until it settles: start long work and return. */
    run: (message: ActionMessage, host: OverlayHost) => void | Promise<void>;
    /** Assistant replies only when omitted. */
    visible?: (message: ActionMessage) => boolean;
    /** Drawn pressed while true. */
    active?: (message: ActionMessage) => boolean;
  }
  /** Newer than HOST_API_VERSION 2: may be missing. Returns an unregister function. */
  export const registerMessageAction: ((action: MessageAction) => () => void) | undefined;

  export interface ConfirmOptions {
    title?: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: string;
  }

  export function useConfirm(): (options: ConfirmOptions) => Promise<boolean>;

  export function request<T>(path: string, init?: RequestInit): Promise<T>;
  export function apiErrorMessage(e: unknown, fallback?: string): string;

  export function Markdown(props: { children: string; className?: string }): ReactNode;
}
