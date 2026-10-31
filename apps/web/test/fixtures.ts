// Builders for the shapes the server sends, with only what a test cares about spelled out.
import { DEFAULT_AUTONOMY, EMPTY_USAGE, newTaskState, type BotSummary, type Project, type RunRecord, type TaskState } from "@shipwith/core";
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

/** A pipeline-v2 task's projection, as the SpecTask holds it. */
export function taskState(over: Partial<TaskState> = {}): TaskState {
  const base = newTaskState(
    {
      id: "task_1",
      accountId: "acct_1",
      projectId: "prj_1",
      title: "Add dark mode",
      body: "A toggle in the header.",
      docs: [],
      config: { repo: "acme/todo", baseBranch: "main", branch: "shipwith/add-dark-mode-abc123", autonomy: DEFAULT_AUTONOMY, deploy: "none", setup: null, checks: null, monitorWindowMin: 30 },
    },
    1_700_000_000_000,
  );
  return { ...base, stage: "drafting", ...over };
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
    hosts: ["server", "runner", "computer"],
    logout: null,
    disabled: false,
    public: {},
    status: { checkedAt: 0, installed: null, version: null, auth: "authenticated" },
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}
