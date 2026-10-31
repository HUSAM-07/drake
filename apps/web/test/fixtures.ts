// Builders for the shapes the server sends, with only what a test cares about spelled out.
import { EMPTY_USAGE, type BotSummary, type Project, type RunRecord } from "@shipwith/core";
import type { ConnectionView } from "../src/lib/api";

export function botSummary(over: Partial<BotSummary> & { id: string }): BotSummary {
  return {
    accountId: "acct_1",
    name: over.id,
    handle: over.id,
    role: "",
    emoji: "🦆",
    color: "#f97316",
    timezone: "UTC",
    createdAt: 0,
    status: "idle",
    unread: 0,
    attention: 0,
    lastMessage: null,
    projectId: null,
    pinned: false,
    hidden: false,
    ...over,
  };
}

export function project(id: string, name = id): Project {
  return { id, name, slug: id, emoji: "📦", color: "#3b82f6", description: "", defaultModel: null, defaultProvider: null, autoAssign: false, supabaseRef: null, position: 0, createdAt: 0 };
}

export function run(over: Partial<RunRecord> & { id: string; botId: string }): RunRecord {
  return { engine: "workflows", status: "running", wakeIds: [], primaryKind: "user_message", surface: "web", thread: "main", steps: 1, usage: EMPTY_USAGE, loadedTools: [], startedAt: Date.now(), ...over };
}

let nextConnection = 0;

/** A connection as GET /api/connections lists it (an OpenRouter key unless told otherwise). */
export function connectionView(over: Partial<ConnectionView> = {}): ConnectionView {
  const driver = over.driver ?? "openrouter";
  return {
    id: `con_${String(++nextConnection).padStart(10, "0")}`,
    driverId: driver,
    driver,
    flavor: null,
    family: "api",
    supported: true,
    label: "OpenRouter",
    color: null,
    host: "any",
    disabled: false,
    public: {},
    status: { checkedAt: 0, installed: null, version: null, auth: "authenticated" },
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}
