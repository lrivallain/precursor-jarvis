import { MessageSquare, Settings2 } from "lucide-react";
import type { SectionHost } from "@precursor/host";
import { PHASE_LABEL } from "./JarvisOrb";
import { openConversation } from "./JarvisMain";
import { useJarvisContext } from "./context";
import { PLUGIN_ID } from "./ids";

export function JarvisSidebar({ host }: { host: SectionHost }) {
  const { status, phase } = useJarvisContext();
  const row =
    "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-text hover:bg-violet-500/10";
  return (
    <div className="flex flex-col gap-1 p-2">
      <div className="px-3 py-2 text-xs uppercase tracking-wide text-muted">{PHASE_LABEL[phase]}</div>
      {status && (
        <button type="button" className={row} onClick={() => openConversation(host, status.chat)}>
          <MessageSquare size={15} /> Historique dans le chat « {status.chat.title} »
        </button>
      )}
      <button type="button" className={row} onClick={() => host.openSettings(PLUGIN_ID)}>
        <Settings2 size={15} /> Voix et modèle
      </button>
    </div>
  );
}
