import type { ReactNode } from "react";
import { usePluginSettings } from "@precursor/host";
import { ChatModelField } from "./ChatModelField";
import { Dropdown } from "./Dropdown";
import { PLUGIN_ID } from "./ids";
import { DEFAULT_PRELOADS, type Preload } from "./preloads";
import { PreloadsSection } from "./PreloadsSection";
import { fittingVoice, voiceLabel, voicesFor } from "./settingsChoices";
import { useJarvisOptions } from "./useSettingsOptions";

type Strategy = "realtime" | "hybrid" | "chat";

interface JarvisSettings extends Record<string, unknown> {
  model: string;
  voice: string;
  language: string;
  silence_ms: number;
  extra_instructions: string;
  engine: Strategy;
  assistant_name: string;
  chat_model: string;
  barge_in: boolean;
  preloads: Preload[];
  dismissed_suggestions: string[];
}

const DEFAULTS: JarvisSettings = {
  model: "gpt-realtime",
  voice: "fr-FR-Vivienne:DragonHDLatestNeural",
  language: "",
  silence_ms: 500,
  extra_instructions: "",
  engine: "realtime",
  assistant_name: "Jarvis",
  chat_model: "",
  barge_in: false,
  preloads: DEFAULT_PRELOADS,
  dismissed_suggestions: [],
};

const STRATEGIES: Record<Strategy, { label: string; hint: string }> = {
  realtime: {
    label: "Temps réel",
    hint: "Le modèle Realtime répond et confie au chat ce qui demande des outils.",
  },
  hybrid: {
    label: "Hybride",
    hint: "Le modèle Realtime répond tout de suite, le modèle du chat traite les demandes qui demandent des outils.",
  },
  chat: {
    label: "Modèle du chat",
    hint: "Le modèle du chat répond à tout, l'assistant lit sa réponse.",
  },
};

const input = "w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-text";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium text-text">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

export function JarvisSettingsPage() {
  const { value, setValue, save, saving, error, dirty } = usePluginSettings<JarvisSettings>(PLUGIN_ID, DEFAULTS);
  const options = useJarvisOptions().data;
  if (!value) return <p className="text-sm text-muted">Chargement…</p>;

  const allVoices = options?.voices ?? [];
  const natives = value.engine === "realtime" ? (options?.native_voices ?? []) : [];
  const language = value.language || options?.speech_language || "";
  const voices = voicesFor(allVoices, language);
  const knownVoice = voices.some((v) => v.name === value.voice) || natives.includes(value.voice);
  const models = options?.realtime_models ?? [];

  const set = (patch: Partial<JarvisSettings>) => {
    const next = { ...value, ...patch };
    const nextLanguage = next.language || options?.speech_language || "";
    const nextNatives = next.engine === "realtime" ? (options?.native_voices ?? []) : [];
    next.voice = fittingVoice(next.voice, allVoices, nextLanguage, nextNatives);
    setValue(next);
  };

  return (
    <div className="flex max-w-xl flex-col gap-5">
      <Field label="Nom de l'assistant" hint="Le nom auquel l'assistant répond.">
        <input
          className={input}
          aria-label="Nom de l'assistant"
          value={value.assistant_name}
          onChange={(e) => set({ assistant_name: e.target.value })}
        />
      </Field>
      <Field label="Stratégie de réponse" hint={STRATEGIES[value.engine]?.hint}>
        <Dropdown
          ariaLabel="Stratégie de réponse"
          value={value.engine}
          onChange={(engine) => set({ engine: engine as Strategy })}
          options={(Object.keys(STRATEGIES) as Strategy[]).map((s) => ({ value: s, label: STRATEGIES[s].label }))}
        />
      </Field>
      <Field label="Modèle Realtime" hint="Le modèle vocal qui écoute et parle.">
        <Dropdown
          ariaLabel="Modèle Realtime"
          value={value.model}
          onChange={(model) => set({ model })}
          options={[
            ...models,
            ...(models.some((m) => m.value === value.model) ? [] : [{ value: value.model, label: value.model }]),
          ]}
        />
      </Field>
      <Field label="Modèle du chat" hint="Le modèle qui traite les demandes confiées au chat.">
        <ChatModelField value={value.chat_model} onChange={(chat_model) => set({ chat_model })} />
      </Field>
      <Field label="Langue" hint="La langue dans laquelle vous parlez.">
        <Dropdown
          ariaLabel="Langue"
          searchable
          value={value.language}
          onChange={(language) => set({ language })}
          options={[
            { value: "", label: "Langue de la dictée", suffix: options?.speech_language || undefined },
            ...(options?.languages ?? []),
            ...(value.language && options && !options.languages.some((l) => l.value === value.language)
              ? [{ value: value.language, label: value.language }]
              : []),
          ]}
        />
      </Field>
      <Field label="Voix" hint={options?.problem ? `Liste des voix indisponible : ${options.problem}` : undefined}>
        <Dropdown
          ariaLabel="Voix"
          searchable
          value={value.voice}
          onChange={(voice) => set({ voice })}
          options={[
            ...voices.map((v) => ({ value: v.name, label: voiceLabel(v), suffix: v.hd ? "HD" : undefined })),
            ...natives.map((n) => ({ value: n, label: n, suffix: "Realtime" })),
            ...(knownVoice ? [] : [{ value: value.voice, label: value.voice }]),
          ]}
        />
      </Field>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1"
          checked={value.barge_in}
          onChange={(e) => set({ barge_in: e.target.checked })}
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-medium text-text">Interrompre l'assistant à la voix</span>
          <span className="text-xs text-muted">
            Avec un casque. Sur haut-parleurs, laissez décoché : le micro se coupe quand l'assistant parle, touchez l'orbe pour l'interrompre.
          </span>
        </span>
      </label>
      <Field label="Silence de fin de phrase (ms)" hint="Le silence qui marque la fin de votre phrase.">
        <input
          className={input}
          aria-label="Silence de fin de phrase"
          type="number"
          min={200}
          max={2000}
          step={50}
          value={value.silence_ms}
          onChange={(e) => set({ silence_ms: Number(e.target.value) })}
        />
      </Field>
      <Field label="Consignes supplémentaires" hint="Ajoutées aux instructions de l'assistant.">
        <textarea
          className={`${input} min-h-24`}
          aria-label="Consignes supplémentaires"
          value={value.extra_instructions}
          onChange={(e) => set({ extra_instructions: e.target.value })}
        />
      </Field>
      <PreloadsSection
        preloads={value.preloads}
        dismissed={value.dismissed_suggestions}
        onChange={(preloads) => set({ preloads })}
        onDismiss={(dismissed_suggestions) => set({ dismissed_suggestions })}
      />
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div>
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => void save()}
          className="rounded-md border border-violet-500/40 bg-violet-500/15 px-4 py-2 text-sm text-text disabled:opacity-50"
        >
          {saving ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}
