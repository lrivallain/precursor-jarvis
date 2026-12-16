import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("./api", () => ({ jarvisApi: {} }));

import { openConversation } from "./open";
import type { Opened } from "./transcript";

const ref = (kind: Opened["kind"]): Opened => ({ kind, id: 7, public_id: "p", title: "t", url: "/x" });

describe("openConversation", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens each kind through the host's matching method", () => {
    const host = { openTopic: vi.fn(), openChat: vi.fn(), openAgent: vi.fn() };
    openConversation(host, ref("topic"));
    openConversation(host, ref("chat"));
    openConversation(host, ref("agent"));
    expect(host.openTopic).toHaveBeenCalledWith(7);
    expect(host.openChat).toHaveBeenCalledWith(7);
    expect(host.openAgent).toHaveBeenCalledWith(7);
  });

  it("falls back to a new tab when the host can't open that kind (an older host)", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    openConversation({ openTopic: vi.fn() }, ref("chat"));
    expect(open).toHaveBeenCalledWith("/x", "_blank", "noopener");
  });
});
