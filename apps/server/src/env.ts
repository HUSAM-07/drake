import type { AgentRunParams } from "./engine/workflows";

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  BOT: DurableObjectNamespace<import("./do/bot").BotAgent>;
  HUB: DurableObjectNamespace<import("./do/hub").AccountHub>;
  COMPUTER: DurableObjectNamespace<import("./do/computer").Computer>;
  RUN_WORKFLOW: Workflow<AgentRunParams>;
  ASSETS?: Fetcher;
  BROWSER?: Fetcher;

  PUBLIC_URL: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_BASE_URL: string;
  DEFAULT_MODEL: string;
  FAST_MODEL: string;
  REVIEW_MODEL: string;
  RUN_ENGINE: "workflows" | "temporal" | "inline";
  TEMPORAL_BRIDGE_URL?: string;
  TEMPORAL_BRIDGE_TOKEN?: string;
  INTERNAL_SECRET?: string;
  ENCRYPTION_KEY?: string;
  COMPUTER_SLEEP_AFTER_MINUTES: string;
  MAX_ITERATIONS: string;
  /** Overrides for testing against local fakes. */
  TELEGRAM_API_URL?: string;
  SLACK_API_URL?: string;
}

export interface AccountRow {
  id: string;
  email: string;
  name: string;
  settings: string;
  created_at: number;
}

export interface AccountSettings {
  timezone?: string;
  quietHours?: { start: number; end: number } | null;
  proactive?: { telegram?: boolean; slack?: boolean };
}

export interface BotRow {
  id: string;
  account_id: string;
  name: string;
  handle: string;
  role: string;
  model: string | null;
  emoji: string;
  color: string;
  timezone: string;
  section: string | null;
  pinned: number;
  hidden: number;
  heartbeat_minutes: number | null;
  webhook_secret: string;
  created_at: number;
}
