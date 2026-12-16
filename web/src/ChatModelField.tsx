import { useState } from "react";
import { Dropdown } from "./Dropdown";
import { chatModelSpec, parseChatModel } from "./settingsChoices";
import { useModels, useProviders } from "./useSettingsOptions";

/** The chat model as three lists: provider (or the app's default), model, effort. */
export function ChatModelField({
  value,
  onChange,
}: {
  value: string;
  onChange: (spec: string) => void;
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
      <Dropdown
        ariaLabel="Fournisseur"
        value={provider}
        onChange={chooseProvider}
        options={[
          { value: "", label: "Modèle par défaut de l'app" },
          ...(providers.data ?? []).map((p) => ({ value: p.id, label: p.label })),
          ...(provider && !providers.data?.some((p) => p.id === provider) ? [{ value: provider, label: provider }] : []),
        ]}
      />
      {provider && (
        <Dropdown
          ariaLabel="Modèle"
          searchable
          value={provider === current.provider ? current.model : ""}
          onChange={chooseModel}
          options={[
            ...(provider === current.provider && current.model ? [] : [{ value: "", label: models.data ? "Choisir un modèle" : models.error ? "Liste indisponible" : "Chargement…" }]),
            ...list.map((m) => ({ value: m.id, label: m.name })),
            ...(current.model && provider === current.provider && !model && models.data ? [{ value: current.model, label: current.model }] : []),
          ]}
        />
      )}
      {model && efforts.length > 0 && (
        <Dropdown
          ariaLabel="Effort de raisonnement"
          value={current.effort}
          onChange={(effort) => onChange(chatModelSpec({ ...current, effort }))}
          options={[{ value: "", label: "Effort auto" }, ...efforts.map((e) => ({ value: e, label: `Effort ${e}` }))]}
        />
      )}
    </div>
  );
}
