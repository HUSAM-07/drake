// Shared domain types for shipwith. Runtime-agnostic: used by the Cloudflare server,
// the Temporal worker, the web app and the CLI.

export type Surface = "web" | "cli" | "telegram" | "slack" | "api" | "system";

export type WakeKind =
  | "user_message"
  | "approval"
  | "bot_message"
  | "webhook"
  | "routine"
  | "heartbeat"
  /** A task from a project's Delegate board. */
  | "task";

export interface WakeEvent {
  id: string;
  botId: string;
  kind: WakeKind;
  priority: number;
  dedupeKey: string;
  surface: Surface;
  /** Text the wake carries (user message, webhook summary, routine prompt...). */
  text: string;
  /** Who produced it: user id, bot handle, routine id, webhook source. */
  author?: string;
  /** Thread the event belongs to: "dm" or a group id. */
  thread: string;
  /** Connector routing so replies go back to where the wake came from. */
  replyTo?: ReplyTarget;
  meta?: Record<string, unknown>;
  receivedAt: number;
  status: "pending" | "running" | "consumed" | "skipped";
  runId?: string;
}

export type ReplyTarget =
  | { kind: "web" }
  | { kind: "cli" }
  | { kind: "telegram"; chatId: number | string; messageId?: number }
  | { kind: "slack"; channel: string; threadTs?: string }
  | { kind: "group"; groupId: string };

export interface BotConfig {
  id: string;
  accountId: string;
  name: string;
  handle: string;
  role: string;
  model?: string;
  emoji: string;
  color: string;
  heartbeatMinutes?: number | null;
  quietHours?: { start: number; end: number; tz: string } | null;
  timezone: string;
  createdAt: number;
}

export type ChatRole = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export type ContentPart =
  | { type: "text"; text: string; cache_control?: { type: "ephemeral" } }
  | { type: "image_url"; image_url: { url: string }; cache_control?: { type: "ephemeral" } };

/** A file a person attached to a message. `url` is a signed link the model provider and the bot's computer can fetch. */
export interface Attachment {
  id: string;
  kind: "image";
  name: string;
  mime: string;
  size: number;
  url: string;
  width?: number;
  height?: number;
}

/** OpenAI-compatible chat message as sent to OpenRouter. */
export interface ChatMessage {
  role: ChatRole;
  content: string | ContentPart[] | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}

export type TranscriptKind =
  | "user"
  | "assistant"
  | "tool_call"
  | "tool_result"
  | "summary"
  | "system_note";

/** A row of a bot's durable transcript. Both the model context and the UI derive from it. */
export interface TranscriptEntry {
  id: string;
  botId: string;
  runId?: string | null;
  thread: string;
  kind: TranscriptKind;
  role: ChatRole;
  /** Display text (user message, assistant text, tool result text). */
  text: string;
  author?: string | null;
  surface?: Surface | null;
  toolCalls?: ToolCall[] | null;
  toolCallId?: string | null;
  toolName?: string | null;
  /** Whether the user saw this as a message (vs. background activity). */
  visible: boolean;
  /** For user entries: wake metadata used to build the <wake> envelope. */
  wake?: { kind: WakeKind; surface: Surface; at: number; author?: string } | null;
  /** Images (and later other files) attached to a user message. */
  attachments?: Attachment[] | null;
  /** Structured result a tool returned for the UI (e.g. a migration card's final state). */
  data?: unknown;
  createdAt: number;
}

export type RunStatus =
  | "queued"
  | "running"
  | "waiting_approval"
  | "completed"
  | "skipped"
  | "failed"
  | "cancelled";

export interface Usage {
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  cost: number;
}

export interface RunRecord {
  id: string;
  botId: string;
  engine: "workflows" | "temporal" | "inline";
  status: RunStatus;
  wakeIds: string[];
  primaryKind: WakeKind;
  surface: Surface;
  replyTo?: ReplyTarget | null;
  thread: string;
  steps: number;
  usage: Usage;
  error?: string | null;
  loadedTools: string[];
  startedAt: number;
  endedAt?: number | null;
}

/**
 * One timed piece of a run, for the trace waterfall: the run itself and sub-agents ("agent"),
 * model calls ("llm") and tool calls ("tool"). Agent spans carry no cost of their own; their
 * totals are the sum of their children.
 */
export interface Span {
  /** Deterministic from the run step (e.g. `<runId>:tool:<callId>`), so a retried step overwrites it. */
  id: string;
  runId: string;
  parentId: string | null;
  kind: "agent" | "llm" | "tool";
  name: string;
  /** Model for agents and model calls; a short argument summary for tools. */
  detail: string;
  /** Icon hint: a model family ("anthropic", "openai"…) or a tool service ("github", "gmail"…). */
  service?: string;
  status: "running" | "done" | "failed" | "cancelled";
  startedAt: number;
  endedAt: number | null;
  tokensIn: number;
  tokensOut: number;
  cost: number;
  input?: string;
  output?: string;
  error?: string;
}

export type ReviewVerdict = "allow" | "ask" | "deny";

export interface ReviewResult {
  verdict: ReviewVerdict;
  reason: string;
  by: "rule" | "model" | "policy";
  /** Set when the review model was called. */
  usage?: Usage;
}

export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired";

export interface Approval {
  id: string;
  botId: string;
  runId: string;
  toolCallId: string;
  tool: string;
  args: Record<string, string | number | boolean | null | object>;
  reason: string;
  unattended: boolean;
  status: ApprovalStatus;
  createdAt: number;
  expiresAt: number;
  resolvedAt?: number | null;
}

export type MemoryScope = "core" | "long" | "shared";

export interface MemoryItem {
  id: string;
  scope: MemoryScope;
  content: string;
  tags: string[];
  botId?: string | null;
  createdAt: number;
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  body: string;
  createdBy?: string | null;
  createdAt: number;
}

export interface Routine {
  id: string;
  botId: string;
  name: string;
  cron: string;
  tz: string;
  prompt: string;
  enabled: boolean;
  nextRunAt: number | null;
  lastRunAt?: number | null;
  createdAt: number;
}

export interface Group {
  id: string;
  name: string;
  botIds: string[];
  createdAt: number;
}

export const EMPTY_USAGE: Usage = { promptTokens: 0, completionTokens: 0, cachedTokens: 0, cost: 0 };

export function addUsage(a: Usage, b: Partial<Usage>): Usage {
  return {
    promptTokens: a.promptTokens + (b.promptTokens ?? 0),
    completionTokens: a.completionTokens + (b.completionTokens ?? 0),
    cachedTokens: a.cachedTokens + (b.cachedTokens ?? 0),
    cost: a.cost + (b.cost ?? 0),
  };
}

// ---------------------------------------------------------------- projects + Delegate board

export interface Project {
  id: string;
  name: string;
  slug: string;
  emoji: string;
  color: string;
  description: string;
  defaultModel: string | null;
  autoAssign: boolean;
  supabaseRef: string | null;
  position: number;
  createdAt: number;
}

export type TaskStatus = "unassigned" | "queued" | "running" | "done" | "failed" | "cancelled";

/** A unit of delegated work on a project's board. */
export interface Task {
  id: string;
  projectId: string;
  title: string;
  body: string;
  /** Services the task touches (github, slack, notion, …), for the card's icons. */
  services: string[];
  estimateMin: number;
  /** True while the cheap model is still estimating. */
  estimating: boolean;
  status: TaskStatus;
  botId: string | null;
  position: number;
  runId: string | null;
  cost: number | null;
  summary: string | null;
  createdBy: string;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}
