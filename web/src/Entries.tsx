import { useEffect, useRef, useState } from "react";
import { ExternalLink, Image, Loader2, Search, TriangleAlert } from "lucide-react";
import type { SectionHost } from "@precursor/host";
import { openLink } from "./open";
import type { Entry, Line, Sources, Visual } from "./transcript";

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

export function EntryView({
  entry,
  host,
  onAsk,
}: {
  entry: Entry;
  host: SectionHost;
  onAsk: (text: string) => void;
}) {
  if (entry.kind === "visual") return <VisualCard visual={entry} onAsk={onAsk} />;
  if (entry.kind === "sources") return <SourcesCard sources={entry} host={host} />;
  return <Bubble line={entry} />;
}
