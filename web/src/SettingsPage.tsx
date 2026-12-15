import type { ReactNode } from "react";
import { usePluginSettings } from "@precursor/host";
import { PLUGIN_ID } from "./ids";

interface JarvisSettings extends Record<string, unknown> {
  model: string;
  voice: string;
  language: string;
  silence_ms: number;
  extra_instructions: string;
  engine: "realtime" | "hybrid" | "chat";
  assistant_name: string;
  chat_model: string;
  weather_place: string;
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
  weather_place: "",
};

const MODELS = [
  "gpt-realtime",
  "gpt-realtime-mini",
  "microsoft-realtime-flash-1",
  "azure-realtime",
  "gpt-4.1-mini",
];

const input = "w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-text";

function Field({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium text-text">{label}</span>
      {children}
      <span className="text-xs text-muted">{hint}</span>
    </label>
  );
}

export function JarvisSettingsPage() {
  const { value, setValue, save, saving, error, dirty } = usePluginSettings<JarvisSettings>(PLUGIN_ID, DEFAULTS);
  if (!value) return <p className="text-sm text-muted">Chargement…</p>;
  const set = (patch: Partial<JarvisSettings>) => setValue({ ...value, ...patch });
  return (
    <div className="flex max-w-xl flex-col gap-5">
      <p className="text-sm text-muted">
        Jarvis parle à travers Azure Voice Live, sur la ressource Azure Speech configurée dans les réglages
        Speech (clé ou connexion Azure CLI).
      </p>
      <Field label="Nom de l'assistant" hint="Comment l'assistant s'appelle et se présente ; le plugin reste « Jarvis ».">
        <input className={input} value={value.assistant_name} onChange={(e) => set({ assistant_name: e.target.value })} />
      </Field>
      <Field
        label="Lieu pour la météo"
        hint="Sa météo est lue d'avance avec l'agenda (Open-Meteo), pour répondre tout de suite. Vide : pas de météo lue d'avance."
      >
        <input className={input} placeholder="Bordeaux" value={value.weather_place} onChange={(e) => set({ weather_place: e.target.value })} />
      </Field>
      <Field
        label="Modèle des réponses du chat"
        hint="fournisseur/modèle/effort, par exemple github_copilot/gpt-5-mini/low. Vide : le modèle par défaut de l'app. Un modèle rapide garde les réponses parlées courtes."
      >
        <input className={input} placeholder="github_copilot/gpt-5-mini/low" value={value.chat_model} onChange={(e) => set({ chat_model: e.target.value })} />
      </Field>
      <Field
        label="Qui répond"
        hint="Temps réel : le modèle vocal répond vite et délègue à Precursor ce qui demande des outils. Modèle du chat (prototype) : Jarvis transcrit, le modèle de la session répond avec tous ses outils, Jarvis lit la réponse."
      >
        <select className={input} value={value.engine} onChange={(e) => set({ engine: e.target.value as JarvisSettings["engine"] })}>
          <option value="realtime">Modèle vocal temps réel</option>
          <option value="hybrid">Hybride : temps réel devant, modèle du chat pour les outils (prototype)</option>
          <option value="chat">Modèle du chat (prototype)</option>
        </select>
      </Field>
      <Field label="Modèle" hint="gpt-realtime : le plus naturel. flash-1 et mini : plus rapides et moins chers.">
        <input className={input} list="jarvis-models" value={value.model} onChange={(e) => set({ model: e.target.value })} />
        <datalist id="jarvis-models">
          {MODELS.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </Field>
      <Field label="Voix" hint="Une voix Azure (fr-FR-Remy:DragonHDLatestNeural…) ou une voix native du modèle.">
        <input className={input} value={value.voice} onChange={(e) => set({ voice: e.target.value })} />
      </Field>
      <Field label="Langue" hint="Vide : la langue de dictée des réglages Speech.">
        <input className={input} placeholder="fr-FR" value={value.language} onChange={(e) => set({ language: e.target.value })} />
      </Field>
      <Field label="Silence de fin de tour (ms)" hint="Plus court répond plus vite ; plus long coupe moins.">
        <input
          className={input}
          type="number"
          min={200}
          max={2000}
          step={50}
          value={value.silence_ms}
          onChange={(e) => set({ silence_ms: Number(e.target.value) })}
        />
      </Field>
      <Field label="Consignes supplémentaires" hint="Ajoutées aux instructions de Jarvis (ton, tutoiement…).">
        <textarea
          className={`${input} min-h-24`}
          value={value.extra_instructions}
          onChange={(e) => set({ extra_instructions: e.target.value })}
        />
      </Field>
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
