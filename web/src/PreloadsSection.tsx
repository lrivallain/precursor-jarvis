import { useState } from "react";
import { CalendarDays, ChevronDown, ChevronUp, FileText, ListChecks, Mail, MessagesSquare, Sparkles, Trash2, Wand2 } from "lucide-react";
import { WHEN_LABELS, moved, newCustom, statLabel, type Preload, type PreloadKind, type PreloadWhen } from "./preloads";
import { useDraft, usePreloadData } from "./usePreloads";

const ICONS: Record<PreloadKind, typeof Mail> = {
  agenda: CalendarDays,
  mails: Mail,
  teams: MessagesSquare,
  tasks: ListChecks,
  files: FileText,
  custom: Wand2,
};

const small = "rounded-md border border-border bg-bg px-2 py-1 text-xs text-text";
const button = "rounded-md border border-border px-3 py-1.5 text-xs text-text hover:bg-surface disabled:opacity-50";

interface Props {
  preloads: Preload[];
  dismissed: string[];
  onChange: (preloads: Preload[]) => void;
  onDismiss: (dismissed: string[]) => void;
}

export function PreloadsSection({ preloads, dismissed, onChange, onDismiss }: Props) {
  const { catalogue, measure, measuring, measureError, suggestions } = usePreloadData(preloads);
  const { draft, busy, error, prepare, clear, clearError } = useDraft();
  const [text, setText] = useState("");
  const max = catalogue?.max_words ?? 2500;
  const total = measure?.words ?? 0;
  const update = (index: number, patch: Partial<Preload>) => onChange(preloads.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  const shown = suggestions.filter((s) => !dismissed.includes(s.request));

  const add = () => {
    if (!draft) return;
    onChange([...preloads, newCustom(draft, `c-${Date.now().toString(36)}`)]);
    clear();
    setText("");
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text">Lectures d'avance</span>
        <span className="text-xs text-muted">Lues à l'ouverture d'une session, pour répondre sans attendre. L'ordre fixe la priorité.</span>
      </div>
      <div className="flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
          <div className={`h-full ${total > max ? "bg-red-500" : "bg-violet-500"}`} style={{ width: `${Math.min(100, Math.round((total / max) * 100))}%` }} />
        </div>
        <span className="text-xs text-muted whitespace-nowrap">
          {measureError ? measureError : measuring && !measure ? "Mesure…" : `≈ ${total} mots sur ${max}`}
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
        {preloads.map((p, i) => {
          const Icon = ICONS[p.kind];
          const source = catalogue?.sources.find((s) => s.kind === p.kind);
          const stat = p.enabled ? measure?.stats[p.id] : undefined;
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <input type="checkbox" aria-label={`Lire ${source?.label ?? p.label}`} checked={p.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} />
              <Icon size={16} className="text-violet-500 shrink-0" aria-hidden />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm text-text">{p.kind === "custom" ? p.label : (source?.label ?? p.kind)}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {p.kind === "custom" ? (
                    <span className="text-xs text-muted">{p.server}.{p.tool}</span>
                  ) : (
                    <select className={small} aria-label="Portée" value={p.scope} onChange={(e) => update(i, { scope: e.target.value })}>
                      {(source?.scopes ?? []).map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  )}
                  <select className={small} aria-label="Quand" value={p.when} onChange={(e) => update(i, { when: e.target.value as PreloadWhen })}>
                    {(Object.keys(WHEN_LABELS) as PreloadWhen[]).map((w) => (
                      <option key={w} value={w}>{WHEN_LABELS[w]}</option>
                    ))}
                  </select>
                </div>
              </div>
              <span className={`text-xs whitespace-nowrap ${stat?.error ? "text-red-500" : "text-muted"}`} data-tooltip={stat?.error ?? undefined}>
                {statLabel(stat)}
              </span>
              <div className="flex items-center">
                <button type="button" className="p-1 text-muted hover:text-text" aria-label="Monter" data-tooltip="Plus prioritaire" onClick={() => onChange(moved(preloads, i, -1))}>
                  <ChevronUp size={14} />
                </button>
                <button type="button" className="p-1 text-muted hover:text-text" aria-label="Descendre" data-tooltip="Moins prioritaire" onClick={() => onChange(moved(preloads, i, 1))}>
                  <ChevronDown size={14} />
                </button>
                {p.kind === "custom" && (
                  <button type="button" className="p-1 text-muted hover:text-red-500" aria-label="Supprimer" data-tooltip="Supprimer" onClick={() => onChange(preloads.filter((_, j) => j !== i))}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-text">Ajouter une lecture</span>
        <div className="flex gap-2">
          <input
            className="flex-1 rounded-md border border-border bg-bg px-3 py-2 text-sm text-text"
            aria-label="Que lire à l'avance"
            placeholder="Les PR qui attendent ma revue"
            value={text}
            onChange={(e) => (setText(e.target.value), clearError())}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void prepare(text))}
          />
          <button type="button" className={button} disabled={busy} onClick={() => void prepare(text)}>
            {busy ? "Préparation…" : "Préparer"}
          </button>
        </div>
        {error && <p className="text-xs text-red-500">{error}</p>}
        {draft && (
          <div className="flex flex-col gap-2 rounded-md border border-border p-3">
            <span className="text-sm text-text">{draft.label}</span>
            <span className="text-xs text-muted">
              Lecture directe : {draft.server}.{draft.tool}, sans passer par le modèle.
            </span>
            {draft.error ? (
              <p className="text-xs text-red-500">L'essai a échoué : {draft.error}</p>
            ) : (
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-surface p-2 text-xs text-muted">
                {`${statLabel({ words: draft.words, seconds: draft.seconds, error: null, cut: false })}\n${draft.preview}`}
              </pre>
            )}
            <div className="flex gap-2">
              <button type="button" className={button} disabled={!!draft.error} onClick={add}>Ajouter</button>
              <button type="button" className={button} onClick={clear}>Annuler</button>
            </div>
          </div>
        )}
        <span className="text-xs text-muted">Vous pouvez aussi le dire : « lis aussi mes PR à l'avance », « arrête de lire mes mails ».</span>
      </div>
      {shown.map((s) => (
        <div key={s.request} className="flex items-start gap-2 rounded-md bg-violet-500/10 p-3">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-violet-500" aria-hidden />
          <div className="flex flex-1 flex-col gap-1">
            <span className="text-sm text-text">Vous demandez souvent : « {s.request} »</span>
            <span className="text-xs text-muted">{s.why}</span>
            <div className="flex gap-2">
              <button type="button" className={button} disabled={busy} onClick={() => (setText(s.request), void prepare(s.request))}>Lire d'avance</button>
              <button type="button" className={button} onClick={() => onDismiss([...dismissed, s.request])}>Ignorer</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
