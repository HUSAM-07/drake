// Client ⇄ server wire protocol shared by the web app, the CLI and connectors.
import type {
  Approval,
  BotConfig,
  MemoryItem,
  RunRecord,
  Span,
  TranscriptEntry,
} from "./types";

/** Events pushed over the realtime WebSocket (/api/realtime). */
export type ServerEvent =
  | { type: "hello"; accountId: string; at: number }
  | { type: "message"; botId: string; entry: TranscriptEntry }
  | { type: "run.status"; botId: string; run: RunRecord }
  | { type: "run.step"; botId: string; runId: string; step: string; detail?: string }
  /** Live state of a long tool call (the whole state each time, so a missed event loses nothing). */
  | { type: "tool.progress"; botId: string; runId: string; toolCallId: string; data: unknown }
  /** A trace span started, grew or finished (the whole span each time). */
  | { type: "span"; botId: string; runId: string; span: Span }
  | { type: "approval.requested"; botId: string; approval: Approval }
  | { type: "approval.resolved"; botId: string; approval: Approval }
  | { type: "bot.updated"; bot: Partial<BotSummary> & { id: string } }
  /** A project's board changed (tasks or agents); clients refetch it. */
  | { type: "board.updated"; projectId: string }
  | { type: "bot.deleted"; botId: string }
  | { type: "memory.written"; botId: string; item: MemoryItem }
  | { type: "group.message"; groupId: string; entry: TranscriptEntry }
  | { type: "pong"; at: number };

export type ClientEvent = { type: "ping" } | { type: "read"; botId: string };

export type BotStatus = "idle" | "working" | "waiting" | "error";

export interface BotSummary extends BotConfig {
  status: BotStatus;
  unread: number;
  attention: number;
  lastMessage?: { text: string; at: number } | null;
  section?: string | null;
  projectId?: string | null;
  /** Measured average spend per minute of run time (falls back to a per-model estimate). */
  costPerMin?: number;
  pinned: boolean;
  hidden: boolean;
}

export interface ApiError {
  error: string;
  detail?: string;
}

export interface SendMessageRequest {
  text: string;
  surface?: "web" | "cli" | "api";
  clientId?: string;
}

export interface SendMessageResponse {
  entry: TranscriptEntry;
  runId: string | null;
  queued: boolean;
}

export interface ApprovalDecisionRequest {
  decision: "approve" | "reject";
}

export const PROTOCOL_VERSION = 1;
