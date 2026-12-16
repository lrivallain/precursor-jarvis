import { useState } from "react";
import { chatModelSpec, parseChatModel } from "./settingsChoices";
import { useModels, useProviders } from "./useSettingsOptions";

/** The chat model as three lists: provider (or the app's default), model, effort. */
export function ChatModelField({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (spec: string) => void;
  className: string;
}) {
  const current = parseChatModel(value);
  const [provider, setProvider] = useState(current.provider);
  const providers = useProviders();
  const models = useModels(provider);
  const list = models.data ?? [];
  const model = list.find((m) => m.id === current.model && provider === current.provider);
  const efforts = model?.supported_reasoning_efforts ?? [];

  const chooseProvider = (next: string) => {
    setProvider(next);
    onChange("");
  };
  const chooseModel = (id: string) => {
    const next = list.find((m) => m.id === id);
    const effort = next?.supported_reasoning_efforts.includes(current.effort) ? current.effort : "";
    onChange(chatModelSpec({ provider, model: id, effort }));
  };

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <select className={className} aria-label="Fournisseur" value={provider} onChange={(e) => chooseProvider(e.target.value)}>
        <option value="">Modèle par défaut de l'app</option>
        {(providers.data ?? []).map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
        {provider && !providers.data?.some((p) => p.id === provider) && <option value={provider}>{provider}</option>}
      </select>
      {provider && (
        <select
          className={className}
          aria-label="Modèle"
          value={provider === current.provider ? current.model : ""}
          onChange={(e) => chooseModel(e.target.value)}
        >
          <option value="" disabled>
            {models.data ? "Choisir un modèle" : models.error ? "Liste indisponible" : "Chargement…"}
          </option>
          {list.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
          {current.model && provider === current.provider && !model && models.data && (
            <option value={current.model}>{current.model}</option>
          )}
        </select>
      )}
      {model && efforts.length > 0 && (
        <select
          className={className}
          aria-label="Effort de raisonnement"
          value={current.effort}
          onChange={(e) => onChange(chatModelSpec({ ...current, effort: e.target.value }))}
        >
          <option value="">Effort auto</option>
          {efforts.map((e) => (
            <option key={e} value={e}>
              Effort {e}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
