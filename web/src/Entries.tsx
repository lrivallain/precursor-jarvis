import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, ExternalLink, Image, Loader2, Search, TriangleAlert } from "lucide-react";
import type { SectionHost } from "@precursor/host";
import { openLink } from "./open";
import { TOOL_LABEL } from "./toolLabels";
import type { Entry, Line, Sources, ToolRun, Visual } from "./transcript";

const MIN_HEIGHT = 120;
const MAX_HEIGHT = 2000;

function Bubble({ line }: { line: Line }) {
  const mine = line.role === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm leading-relaxed ${
          mine ? "bg-violet-500/15 text-text" : "border border-border bg-surface text-text"
        } ${line.live ? "opacity-80" : ""}`}
      >
        {line.text}
      </div>
    </div>
  );
}

/** A canvas in a sandboxed frame, sized and able to ask, through the canvas SDK. */
function VisualCard({ visual, onAsk }: { visual: Visual; onAsk: (text: string) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(320);

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const data = e.data as { type?: string; height?: unknown; text?: unknown } | null;
      if (data?.type === "precursor:canvas-resize" && typeof data.height === "number") {
        setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(data.height))));
      } else if (data?.type === "precursor:canvas-ask" && typeof data.text === "string") {
        onAsk(data.text);
      }
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [onAsk]);

  return (
    <div className="overflow-hidden rounded-xl border border-violet-500/30 bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs text-muted">
        <Image size={13} className="text-violet-600 dark:text-violet-300" />
        <span className="min-w-0 flex-1 truncate text-text">{visual.title}</span>
        {visual.url && (
          <a
            href={visual.url}
            target="_blank"
            rel="noopener"
            aria-label="Ouvrir le visuel"
            data-tooltip="Ouvrir dans un onglet"
            className="rounded p-0.5 hover:bg-violet-500/10"
          >
            <ExternalLink size={13} />
          </a>
        )}
      </div>
      {visual.status === "ready" && visual.url ? (
        <iframe
          ref={frame}
          title={visual.title}
          src={visual.url}
          style={{ height }}
          className="block w-full border-0"
          sandbox="allow-scripts allow-same-origin allow-downloads allow-popups allow-modals"
        />
      ) : visual.status === "failed" ? (
        <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted">
          <TriangleAlert size={14} /> Le visuel n'a pas pu être préparé.
        </div>
      ) : (
        <div className="flex items-center gap-2 px-3 py-6 text-sm text-muted">
          <Loader2 size={14} className="animate-spin" /> Jarvis prépare le visuel…
        </div>
      )}
    </div>
  );
}

function SourcesCard({ sources, host }: { sources: Sources; host: SectionHost }) {
  return (
    <div className="rounded-xl border border-border bg-surface/60 px-3 py-2">
      <div className="mb-1 flex items-center gap-1.5 text-xs text-muted">
        <Search size={12} /> « {sources.query} »
      </div>
      <ul className="flex flex-col">
        {sources.hits.map((hit, i) => (
          <li key={`${hit.url ?? ""}-${i}`}>
            <button
              type="button"
              disabled={!hit.url}
              onClick={() => void openLink(host, hit.url)}
              className="flex w-full items-baseline gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-violet-500/10 disabled:cursor-default disabled:hover:bg-transparent"
            >
              <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted">{hit.source_kind}</span>
              <span className="truncate text-text">{hit.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function seconds(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`;
}

/** Re-render every second while `on`, for a live timer. */
function useTick(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [on]);
  return now;
}

/** A tool Jarvis ran: a live timer while it works, then what it brought back, folded. */
function ToolCard({ run }: { run: ToolRun }) {
  const running = run.status === "running";
  const now = useTick(running);
  const label = TOOL_LABEL[run.name] ?? { running: run.name, done: run.name, Icon: Search };
  const elapsed = run.startedAt ? seconds((run.endedAt ?? now) - run.startedAt) : null;
  const head = (
    <span className="flex min-w-0 items-center gap-2">
      {running ? (
        <Loader2 size={13} className="shrink-0 animate-spin text-violet-600 dark:text-violet-300" />
      ) : (
        <Check size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
      )}
      <label.Icon size={13} className="shrink-0 text-muted" />
      <span className="truncate">{running ? label.running : label.done}</span>
      {run.request && <span className="truncate text-muted">· {run.request}</span>}
      {elapsed && <span className="ml-auto shrink-0 tabular-nums text-muted">{elapsed}</span>}
    </span>
  );
  return (
    <div className={`rounded-xl border text-xs text-text ${running ? "jarvis-working border-violet-500/40" : "border-border"}`}>
      {run.output ? (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-1 px-3 py-2">
            <ChevronRight size={12} className="shrink-0 text-muted transition-transform group-open:rotate-90" />
            {head}
          </summary>
          <div className="max-h-72 overflow-y-auto whitespace-pre-wrap border-t border-border px-3 py-2 leading-relaxed text-muted">
            {run.output}
          </div>
        </details>
      ) : (
        <div className="px-3 py-2">{head}</div>
      )}
    </div>
  );
}

export function EntryView({
  entry,
  host,
  onAsk,
}: {
  entry: Entry;
  /** Without a section host (the composer strip), search results are left out. */
  host?: SectionHost;
  onAsk: (text: string) => void;
}) {
  if (entry.kind === "visual") return <VisualCard visual={entry} onAsk={onAsk} />;
  if (entry.kind === "sources") return host ? <SourcesCard sources={entry} host={host} /> : null;
  if (entry.kind === "tool") return <ToolCard run={entry} />;
  return <Bubble line={entry} />;
}
