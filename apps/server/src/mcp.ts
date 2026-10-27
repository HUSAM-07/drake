// shipwith's MCP server, for a bot's turn running in the user's own agent (Claude Code on their
// runner, on their Claude plan). The agent reaches the bot's tools here: memory, routines,
// connected apps, messages to the user, plus `approve`, which answers the agent's own permission
// prompts (its shell, its file edits) under the bot's permission mode.
//
// Streamable HTTP, JSON responses only (no server-initiated stream). Every request carries a token
// for one run of one bot, signed by us and short-lived; the bot also checks the run is still the
// one this job belongs to, so a token outlives nothing.
import { Hono } from "hono";
import type { AppEnv } from "./auth";
import { b64url, fromB64url, hmacSha256Hex, requireSecret, timingSafeEqual } from "./crypto";
import type { Env } from "./env";

const enc = new TextEncoder();
const dec = new TextDecoder();

export interface RunClaims {
  accountId: string;
  botId: string;
  runId: string;
  jobId: string;
}

interface TokenBody {
  a: string;
  b: string;
  r: string;
  j: string;
  e: number;
}

const tokenKey = (env: Env) => `mcp-run:${requireSecret(env)}`;
const PREFIX = "mcp1";
const MAX_BODY = 1024 * 1024;

export async function issueRunToken(env: Env, c: RunClaims, ttlMs: number): Promise<string> {
  const body: TokenBody = { a: c.accountId, b: c.botId, r: c.runId, j: c.jobId, e: Date.now() + ttlMs };
  const payload = b64url(enc.encode(JSON.stringify(body)));
  return `${PREFIX}.${payload}.${await hmacSha256Hex(tokenKey(env), payload)}`;
}

/** The run a token is for, or null if it's forged or expired. */
export async function verifyRunToken(env: Env, token: string | null | undefined): Promise<RunClaims | null> {
  const [prefix, payload, sig] = (token ?? "").split(".");
  if (prefix !== PREFIX || !payload || !sig || !timingSafeEqual(await hmacSha256Hex(tokenKey(env), payload), sig)) return null;
  try {
    const t = JSON.parse(dec.decode(fromB64url(payload))) as TokenBody;
    if (typeof t.e !== "number" || t.e < Date.now()) return null;
    return { accountId: t.a, botId: t.b, runId: t.r, jobId: t.j };
  } catch {
    return null;
  }
}

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

export const mcpPublic = new Hono<AppEnv>();

const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** The approval tool's schema: what Claude Code sends to its --permission-prompt-tool. */
const APPROVE_TOOL = {
  name: "approve",
  description: "Asks shipwith whether one of your own tools (a shell command, a file edit) may run. Called by Claude Code for its permission prompts.",
  inputSchema: { type: "object", properties: { tool_name: { type: "string" }, input: { type: "object" }, tool_use_id: { type: "string" } }, required: ["tool_name", "input"] },
};

mcpPublic.post("/api/mcp", async (c) => {
  const auth = c.req.header("authorization");
  const claims = await verifyRunToken(c.env, auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null);
  if (!claims) return c.json(fail(null, -32001, "unauthorized"), 401);
  const raw = await c.req.text();
  if (raw.length > MAX_BODY) return c.json(fail(null, -32600, "request too large"), 413);
  let msg: Rpc | Rpc[];
  try {
    msg = JSON.parse(raw);
  } catch {
    return c.json(fail(null, -32700, "parse error"), 400);
  }
  const bot = c.env.BOT.get(c.env.BOT.idFromName(claims.botId));
  const handle = async (m: Rpc): Promise<object | null> => {
    // Notifications (no id) get no answer.
    if (m.id === undefined || m.id === null) return null;
    const p = m.params ?? {};
    switch (m.method) {
      case "initialize":
        return ok(m.id, { protocolVersion: typeof p.protocolVersion === "string" ? p.protocolVersion : "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "shipwith", version: "1" } });
      case "ping":
        return ok(m.id, {});
      case "tools/list": {
        const tools = await bot.mcpTools(claims);
        return tools ? ok(m.id, { tools: [...tools, APPROVE_TOOL] }) : fail(m.id, -32002, "This turn is over");
      }
      case "tools/call": {
        const name = typeof p.name === "string" ? p.name : "";
        const args = p.arguments && typeof p.arguments === "object" && !Array.isArray(p.arguments) ? (p.arguments as Record<string, unknown>) : {};
        if (name === APPROVE_TOOL.name) {
          const decision = await bot.mcpApprove(claims, { tool: String(args.tool_name ?? ""), input: (args.input as Record<string, unknown>) ?? {}, toolUseId: typeof args.tool_use_id === "string" ? args.tool_use_id : null });
          return ok(m.id, { content: [{ type: "text", text: JSON.stringify(decision) }] });
        }
        const r = await bot.mcpCall(claims, name, args);
        return ok(m.id, { content: [{ type: "text", text: r.output }], isError: !r.ok });
      }
      default:
        return fail(m.id, -32601, `Unknown method ${m.method ?? ""}`);
    }
  };
  if (Array.isArray(msg)) {
    const out = (await Promise.all(msg.slice(0, 20).map(handle))).filter(Boolean);
    return out.length ? c.json(out) : c.body(null, 202);
  }
  const out = await handle(msg);
  return out ? c.json(out) : c.body(null, 202);
});

// No server-to-client stream: the agent only ever POSTs.
mcpPublic.get("/api/mcp", (c) => c.body(null, 405));
mcpPublic.delete("/api/mcp", (c) => c.body(null, 405));
