import { useEffect, useRef, type ReactNode } from "react";
import { usePluginSettings } from "@precursor/host";
import { ChatModelField } from "./ChatModelField";
import { Dropdown } from "./Dropdown";
import { PLUGIN_ID } from "./ids";
import { jarvis } from "./jarvisStore";
import { DEFAULT_PRELOADS, type Preload } from "./preloads";
import { PreloadsSection } from "./PreloadsSection";
import { fittingVoice, voiceLabel, voicesFor } from "./settingsChoices";
import { useJarvisOptions } from "./useSettingsOptions";
import { setToneTunerOpen } from "./ToneTuner";

type Strategy = "realtime" | "hybrid" | "chat";

interface JarvisSettings extends Record<string, unknown> {
  model: string;
  voice: string;
  language: string;
  silence_ms: number;
  extra_instructions: string;
  engine: Strategy;
  assistant_name: string;
  /** A wake word's model key, empty when off; it names the assistant. */
  wake_word: string;
  /** Said when the wake word wakes it; empty: a word or two of its own. */
  greeting: string;
  /** Tones when it wakes, listens, pauses and ends. */
  tones: boolean;
  chat_model: string;
  preloads: Preload[];
  dismissed_suggestions: string[];
}

const DEFAULTS: JarvisSettings = {
  model: "gpt-realtime-1.5",
  voice: "fr-FR-Vivienne:DragonHDLatestNeural",
  language: "",
  silence_ms: 500,
  extra_instructions: "",
  engine: "realtime",
  assistant_name: "Jarvis",
  wake_word: "",
  greeting: "",
  tones: true,
  chat_model: "",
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

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium text-text">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

export function JarvisSettingsPage() {
  const { value, setValue, save, saving, error, dirty, sharedSave } = usePluginSettings<JarvisSettings>(
    PLUGIN_ID,
    DEFAULTS,
  );
  const options = useJarvisOptions().data;
  // A save just landed (this page's button, or the panel's own Save on a host
  // with #667): re-read the status so a new name reaches the section, the
  // message kinds and the composer button without a reload.
  const edited = useRef(false);
  useEffect(() => {
    if (dirty) edited.current = true;
    else if (edited.current && !saving) {
      edited.current = false;
      void jarvis.refreshStatus();
    }
  }, [dirty, saving]);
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

  const wakeWords = options?.wake_words ?? [];
  const wake = wakeWords.find((w) => w.value === value.wake_word);

  return (
    <div className="flex max-w-xl flex-col gap-5">
      <Field
        label="Nom de l'assistant"
        hint={wake ? "Fixé par le mot d'activation." : "Le nom auquel l'assistant répond."}
      >
        <input
          className={`${input} disabled:opacity-60`}
          aria-label="Nom de l'assistant"
          disabled={Boolean(wake)}
          value={wake ? wake.name : value.assistant_name}
          onChange={(e) => set({ assistant_name: e.target.value })}
        />
      </Field>
      <Field
        label="Mot d'activation"
        hint={
          <>
            Démarre ou reprend une session, entendu dans la page seulement. Le mot nomme l'assistant. Modèles{" "}
            <a
              href="https://github.com/dscripka/openWakeWord"
              target="_blank"
              rel="noreferrer"
              className="text-violet-600 underline hover:no-underline dark:text-violet-300"
            >
              openWakeWord
            </a>
            , 16 Mo au premier usage.
          </>
        }
      >
        <Dropdown
          ariaLabel="Mot d'activation"
          value={value.wake_word}
          onChange={(wake_word) => {
            const picked = wakeWords.find((w) => w.value === wake_word);
            set(picked ? { wake_word, assistant_name: picked.name } : { wake_word: "" });
          }}
          options={[
            { value: "", label: "Désactivé" },
            ...wakeWords.map((w) => ({ value: w.value, label: `« ${w.phrase} »` })),
          ]}
        />
      </Field>
      {value.wake_word && (
        <Field label="Message d'accueil" hint="Dit au réveil par le mot d'activation. Vide : quelques mots de l'assistant.">
          <input
            className={input}
            aria-label="Message d'accueil"
            placeholder="Oui ?"
            maxLength={200}
            value={value.greeting}
            onChange={(e) => set({ greeting: e.target.value })}
          />
        </Field>
      )}
      <Field label="Sons" hint="Les signaux de réveil, d'écoute, de pause et de fin.">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-text">
            <input
              type="checkbox"
              checked={value.tones}
              onChange={(e) => set({ tones: e.target.checked })}
              className="accent-violet-600"
            />
            Activer les sons
          </label>
          <button
            type="button"
            disabled={!value.tones}
            onClick={() => setToneTunerOpen(true)}
            className="rounded-md border border-border px-3 py-1.5 text-sm text-text hover:bg-violet-500/10 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
          >
            Régler le volume…
          </button>
        </div>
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
      {/* The Settings panel's Save saves this page on a host with #667, and shows its errors. */}
      {!sharedSave && error && <p className="text-sm text-red-500">{error}</p>}
      {!sharedSave && (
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
      )}
    </div>
  );
}
