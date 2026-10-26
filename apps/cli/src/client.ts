// Config + REST/WebSocket client for the shipwith app server.
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Approval, BotSummary, Routine, RunRecord, ServerEvent, TranscriptEntry } from "@shipwith/core";

export interface Config {
  server: string;
  token?: string;
  email?: string;
}

/** `shipwith runner`'s own credential (runner.json): scoped to its socket and artifact uploads. */
export interface RunnerCredential {
  server: string;
  runnerId: string;
  secret: string;
}

// The CLI was called drake-cli before; its env vars and config still work as a fallback.
const env = (name: string) => process.env[`SHIPWITH_${name}`] ?? process.env[`DRAKE_${name}`];
const configHome = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
const CONFIG_PATH = env("CONFIG") ?? join(configHome, "shipwith", "config.json");
const LEGACY_CONFIG_PATH = join(configHome, "drake", "config.json");
const LEGACY_SERVER = "https://drake.ihusam.tech";

/** The hosted shipwith. Point elsewhere with `shipwith login --server <url>` or SHIPWITH_URL. */
export const DEFAULT_SERVER = "https://app.shipwith.si";

function readConfig(path: string): Partial<Config> | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Partial<Config>;
  } catch {
    return null;
  }
}

export function loadConfig(): Config {
  let saved = readConfig(CONFIG_PATH);
  if (!saved && !env("CONFIG")) {
    // First run after the rename: carry a drake-cli login over (same server, new address).
    const legacy = readConfig(LEGACY_CONFIG_PATH);
    if (legacy) {
      saved = { ...legacy, server: !legacy.server || legacy.server === LEGACY_SERVER ? DEFAULT_SERVER : legacy.server };
      saveConfig({ server: DEFAULT_SERVER, ...saved } as Config);
    }
  }
  const cfg: Config = { server: DEFAULT_SERVER, ...saved };
  if (env("URL")) cfg.server = env("URL")!;
  if (env("TOKEN")) cfg.token = env("TOKEN");
  cfg.server = cfg.server.replace(/\/$/, "");
  return cfg;
}

/** Writes a private file: the folder is 0700 and the file 0600, including files made by older versions. */
function writePrivate(path: string, data: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  chmodSync(dirname(path), 0o700);
  writeFileSync(path, data, { mode: 0o600 });
  chmodSync(path, 0o600);
}

export function saveConfig(cfg: Config): void {
  const { server, token, email } = cfg;
  writePrivate(CONFIG_PATH, JSON.stringify({ server, token, email }, null, 2));
}

export const configPath = CONFIG_PATH;
export const configDir = dirname(CONFIG_PATH);
const RUNNER_PATH = join(configDir, "runner.json");

export function loadRunnerCredential(server: string): RunnerCredential | null {
  const r = readConfig(RUNNER_PATH) as Partial<RunnerCredential> | null;
  return r?.secret && r.runnerId && r.server === server ? (r as RunnerCredential) : null;
}

export function saveRunnerCredential(r: RunnerCredential): void {
  writePrivate(RUNNER_PATH, JSON.stringify(r, null, 2));
}

export function forgetRunnerCredential(): void {
  rmSync(RUNNER_PATH, { force: true });
}

export interface KeyStatus {
  connected: boolean;
  sharedKey?: boolean;
  last4?: string;
  source?: "oauth" | "paste";
  valid?: boolean;
  usage?: number | null;
  limit?: number | null;
}

export class ShipwithError extends Error {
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
      throw new ShipwithError(0, `Can't reach ${this.cfg.server} (${(err as Error).message}). Set the server with: shipwith login --server <url>`);
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { error: text };
    }
    if (res.status === 401 && path !== "/api/auth/login") throw new ShipwithError(401, "Not logged in (or the token expired). Run: shipwith login");
    if (!res.ok) throw new ShipwithError(res.status, json?.detail ?? json?.error ?? `HTTP ${res.status}`);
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
    if (bots.length === 0) throw new ShipwithError(404, "You have no bots yet. Create one: shipwith bots create <name>");
    if (!ref) return bots.find((b) => b.pinned) ?? bots.sort((a, b) => a.createdAt - b.createdAt)[0];
    const r = ref.replace(/^@/, "").toLowerCase();
    const bot = bots.find((b) => b.id === ref || b.handle === r || b.name.toLowerCase() === r);
    if (!bot) throw new ShipwithError(404, `No bot "${ref}". Try: shipwith bots`);
    return bot;
  }

  /** Realtime event stream with automatic reconnect. Returns a stop function. */
  subscribe(onEvent: (e: ServerEvent) => void, onStatus?: (connected: boolean) => void): () => void {
    let ws: WebSocket | null = null;
    let stopped = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval> | undefined;
    const open = async () => {
      if (stopped) return;
      // The token stays in a header; the socket URL carries a 30-second, single-use ticket.
      let ticket: string;
      try {
        ticket = (await this.req<{ ticket: string }>("POST", "/api/socket-ticket", { client: "cli" })).ticket;
      } catch {
        setTimeout(open, Math.min(15_000, 500 * 2 ** retry++));
        return;
      }
      ws = new WebSocket(`${this.cfg.server.replace(/^http/, "ws")}/api/realtime?client=cli&ticket=${encodeURIComponent(ticket)}`);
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
    void open();
    return () => {
      stopped = true;
      clearInterval(ping);
      ws?.close();
    };
  }
}
