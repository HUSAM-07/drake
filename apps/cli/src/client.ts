// Config + REST/WebSocket client for the Drake app server.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Approval, BotSummary, Routine, RunRecord, ServerEvent, TranscriptEntry } from "@drake/core";

export interface Config {
  server: string;
  token?: string;
  email?: string;
}

const CONFIG_PATH = process.env.DRAKE_CONFIG ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "drake", "config.json");

/** The hosted Drake. Point elsewhere with `drake login --server <url>` or DRAKE_URL. */
export const DEFAULT_SERVER = "https://drake.ihusam.tech";

export function loadConfig(): Config {
  let cfg: Config = { server: DEFAULT_SERVER };
  try {
    cfg = { ...cfg, ...JSON.parse(readFileSync(CONFIG_PATH, "utf8")) };
  } catch {
    // first run
  }
  if (process.env.DRAKE_URL) cfg.server = process.env.DRAKE_URL;
  if (process.env.DRAKE_TOKEN) cfg.token = process.env.DRAKE_TOKEN;
  cfg.server = cfg.server.replace(/\/$/, "");
  return cfg;
}

export function saveConfig(cfg: Config): void {
  mkdirSync(dirname(CONFIG_PATH), { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}

export const configPath = CONFIG_PATH;

export interface KeyStatus {
  connected: boolean;
  sharedKey?: boolean;
  last4?: string;
  source?: "oauth" | "paste";
  valid?: boolean;
  usage?: number | null;
  limit?: number | null;
}

export class DrakeError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export class Client {
  constructor(public cfg: Config) {}

  async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.cfg.server}${path}`, {
        method,
        headers: { "content-type": "application/json", ...(this.cfg.token ? { authorization: `Bearer ${this.cfg.token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      throw new DrakeError(0, `Can't reach ${this.cfg.server} (${(err as Error).message}). Set the server with: drake login --server <url>`);
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { error: text };
    }
    if (res.status === 401 && path !== "/api/auth/login") throw new DrakeError(401, "Not logged in (or the token expired). Run: drake login");
    if (!res.ok) throw new DrakeError(res.status, json?.detail ?? json?.error ?? `HTTP ${res.status}`);
    return json as T;
  }

  bots = () => this.req<BotSummary[]>("GET", "/api/bots");
  createBot = (b: { name: string; role?: string }) => this.req<BotSummary>("POST", "/api/bots", b);
  messages = (botId: string, limit = 60) => this.req<TranscriptEntry[]>("GET", `/api/bots/${botId}/messages?limit=${limit}`);
  send = (botId: string, text: string) => this.req<{ entry: TranscriptEntry; runId: string | null; queued: boolean }>("POST", `/api/bots/${botId}/messages`, { text, surface: "cli", clientId: `cli_${Date.now()}_${Math.random().toString(36).slice(2, 7)}` });
  read = (botId: string) => this.req("POST", `/api/bots/${botId}/read`);
  runs = (botId: string) => this.req<RunRecord[]>("GET", `/api/bots/${botId}/runs?limit=10`);
  approvals = () => this.req<Approval[]>("GET", "/api/approvals");
  decide = (botId: string, id: string, decision: "approve" | "reject") => this.req<Approval>("POST", `/api/approvals/${botId}/${id}`, { decision });
  routines = (botId: string) => this.req<Routine[]>("GET", `/api/bots/${botId}/routines`);
  addRoutine = (botId: string, b: { name: string; cron: string; prompt: string; tz?: string }) => this.req<Routine>("POST", `/api/bots/${botId}/routines`, b);
  deleteRoutine = (botId: string, rid: string) => this.req("DELETE", `/api/bots/${botId}/routines/${rid}`);
  me = () => this.req<{ id: string; email: string; name: string; openrouter?: { connected: boolean; last4: string | null } }>("GET", "/api/me");
  keyStatus = () => this.req<KeyStatus>("GET", "/api/keys/openrouter");
  setKey = (key: string) => this.req<KeyStatus>("PUT", "/api/keys/openrouter", { key });
  removeKey = () => this.req("DELETE", "/api/keys/openrouter");
  health = () => this.req<{ ok: boolean; engine: string; llm: string }>("GET", "/api/health");

  async resolveBot(ref: string | undefined): Promise<BotSummary> {
    const bots = await this.bots();
    if (bots.length === 0) throw new DrakeError(404, "You have no bots yet. Create one: drake bots create <name>");
    if (!ref) return bots.find((b) => b.pinned) ?? bots.sort((a, b) => a.createdAt - b.createdAt)[0];
    const r = ref.replace(/^@/, "").toLowerCase();
    const bot = bots.find((b) => b.id === ref || b.handle === r || b.name.toLowerCase() === r);
    if (!bot) throw new DrakeError(404, `No bot "${ref}". Try: drake bots`);
    return bot;
  }

  /** Realtime event stream with automatic reconnect. Returns a stop function. */
  subscribe(onEvent: (e: ServerEvent) => void, onStatus?: (connected: boolean) => void): () => void {
    let ws: WebSocket | null = null;
    let stopped = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval> | undefined;
    const url = `${this.cfg.server.replace(/^http/, "ws")}/api/realtime?client=cli&token=${encodeURIComponent(this.cfg.token ?? "")}`;
    const open = () => {
      if (stopped) return;
      ws = new WebSocket(url);
      ws.onopen = () => {
        retry = 0;
        onStatus?.(true);
        ping = setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('{"type":"ping"}'), 25_000);
      };
      ws.onmessage = (m) => {
        try {
          onEvent(JSON.parse(String(m.data)));
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        clearInterval(ping);
        onStatus?.(false);
        if (!stopped) setTimeout(open, Math.min(10_000, 500 * 2 ** retry++));
      };
      ws.onerror = () => {};
    };
    open();
    return () => {
      stopped = true;
      clearInterval(ping);
      ws?.close();
    };
  }
}
