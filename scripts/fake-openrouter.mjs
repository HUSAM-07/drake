#!/usr/bin/env node
// TEST FIXTURE — a scripted stand-in for OpenRouter's /chat/completions, used only by
// scripts/e2e.mjs to exercise the real server end-to-end without network access or
// API spend. It is never used in production; point OPENROUTER_BASE_URL at
// https://openrouter.ai/api/v1 for real inference.
//
// It also fakes the Telegram Bot API and Slack Web API (under /telegram and /slack) and
// records every outbound connector call so the e2e test can assert on deliveries.
import http from "node:http";
import { handleSupabase } from "./fake-supabase.mjs";

// The migration from the database-migration design video, against fake-supabase.mjs's seed data.
export const VIDEO_MIGRATION = `create table workspaces (id uuid primary key default gen_random_uuid(), name text not null unique, created_at timestamptz not null default now());
insert into workspaces (name) select distinct org from users order by org;
alter table users add column workspace_id uuid references workspaces(id);
update users set workspace_id = w.id from workspaces w where w.name = users.org;
alter table projects rename column owner to created_by;
alter table projects add column workspace_id uuid references workspaces(id);
update projects set workspace_id = u.workspace_id from users u where u.id = projects.created_by;
alter table messages add column workspace_id uuid references workspaces(id);
update messages set workspace_id = p.workspace_id from projects p where p.id = messages.project_id;
create index concurrently messages_workspace_id_idx on messages (workspace_id);`;
const BROKEN_MIGRATION = "alter table users add column plan text; update accounts set plan = 'free';";

const port = Number(process.env.PORT ?? 8790);
const outbox = [];
/** System prompt of the latest main-model call (not the gate/review/summary helpers), for prompt assertions. */
let lastBotSystem = "";

const text = (m) => (typeof m?.content === "string" ? m.content : Array.isArray(m?.content) ? m.content.map((p) => p.text ?? "").join("") : "");
let n = 0;
const call = (name, args) => ({ id: `call_${++n}`, type: "function", function: { name, arguments: JSON.stringify(args) } });

function reply(body) {
  const msgs = body.messages ?? [];
  const sys = text(msgs[0]);
  const last = msgs[msgs.length - 1];
  const lastUser = [...msgs].reverse().find((m) => m.role === "user");
  const u = text(lastUser);
  const has = (name) => (body.tools ?? []).some((t) => t.function.name === name);

  if (sys.startsWith("You are the wake-up gate")) return { content: JSON.stringify({ proceed: /URGENT|deploy failed/i.test(u), reason: "scripted gate" }) };
  if (sys.startsWith("You are Auto Review")) return { content: JSON.stringify(/publish|deploy|rm /i.test(u) ? { verdict: "ask", reason: "externally visible action" } : { verdict: "allow", reason: "in scope" }) };
  if (sys.startsWith("Summarise the earlier part")) return { content: "- Goals: test\n- Work done: lots" };
  if (sys.includes("You are a sub-agent")) return { content: "Sub-agent findings: 3 relevant items." };
  if (sys.startsWith("You estimate tasks")) {
    // Plain-word matches, plus a few phrases the demo board uses.
    const lower = u.toLowerCase();
    const hints = { checkout: ["github"], churn: ["slack", "notion"], "pricing page": ["figma"], crm: ["hubspot"], "release notes": ["notion", "github"], stripe: ["stripe", "github"] };
    const services = [...new Set([...["github", "slack", "notion"].filter((s) => lower.includes(s)), ...Object.entries(hints).flatMap(([k, v]) => (lower.includes(k) ? v : []))])];
    return { content: JSON.stringify({ minutes: /quick/i.test(u) ? 5 : 20, services }) };
  }

  if (last?.role === "tool") {
    const r = text(last);
    if (has("create_routine") && /remind me/i.test(u) && !msgs.some((m) => m.tool_calls?.some((c) => c.function.name === "create_routine"))) {
      return { tool_calls: [call("create_routine", { name: "standup", cron: "0 9 * * 1-5", prompt: "Remind the human about standup" })] };
    }
    const called = (name) => msgs.some((m) => m.tool_calls?.some((c) => c.function.name === name));
    // Only calls made since the latest user message (this request), not earlier turns in the history.
    const sinceUser = msgs.slice(msgs.lastIndexOf(lastUser) + 1);
    const calledNow = (name) => sinceUser.some((m) => m.tool_calls?.some((c) => c.function.name === name));
    if (has("gmail_search") && /check my email/i.test(u) && !called("gmail_search")) return { tool_calls: [call("gmail_search", { query: "is:unread" })] };
    if (has("gmail_send") && /email bob/i.test(u) && !called("gmail_send")) {
      return { tool_calls: [call("gmail_send", { to: "bob@example.com", subject: "Hello from shipwith", body: "Hi Bob, this was sent by shipwith." })] };
    }
    if (/broken migration on @Supabase/i.test(u)) {
      if (has("supabase_dry_run") && !calledNow("supabase_dry_run")) return { tool_calls: [call("supabase_dry_run", { sql: BROKEN_MIGRATION })] };
    } else if (/migration on @Supabase/i.test(u)) {
      if (has("supabase_schema") && !calledNow("supabase_schema")) return { tool_calls: [call("supabase_schema", {})] };
      if (has("supabase_dry_run") && !calledNow("supabase_dry_run")) return { tool_calls: [call("supabase_dry_run", { sql: VIDEO_MIGRATION })] };
      if (has("supabase_apply_migration") && !calledNow("supabase_apply_migration") && /succeeded/.test(r)) {
        return {
          content: "It's safe to run, so I'm applying it to **acme-prod** now. It moves everything into workspaces, one table at a time:",
          tool_calls: [call("supabase_apply_migration", { name: "add_workspaces", sql: VIDEO_MIGRATION, summaries: { workspaces: "New table, a workspace for each organisation" } })],
        };
      }
      const took = r.match(/in ([\d.]+)s/);
      if (took) return { content: `Done in **${took[1]}s.** Every user, project and message now belongs to a workspace.` };
    }
    if (has("create_task") && /on the board/i.test(u) && !called("create_task")) {
      return { tool_calls: [call("create_task", { title: "Write the launch blog post", body: "800 words, link the changelog." })] };
    }
    if (has("send_to_bot") && /ask @(\w+)/i.test(u) && !msgs.some((m) => m.tool_calls?.some((c) => c.function.name === "send_to_bot"))) {
      return { tool_calls: [call("send_to_bot", { handle: u.match(/ask @(\w+)/i)[1], text: "Can you look into this?" })] };
    }
    return { content: `Done. ${r.split("\n")[0].slice(0, 120)}` };
  }
  if (/<wake kind="task"/.test(u)) {
    const title = (u.match(/Task: (.+)/) ?? [])[1] ?? "the task";
    // "SLOW" holds the reply 3s (queue tests); "SLOW:<seconds>" holds it longer (demo boards).
    const hold = u.match(/SLOW(?::(\d+))?/);
    return { content: `Finished: ${title}`, delay: hold ? (hold[1] ? Number(hold[1]) * 1000 : 3000) : 0 };
  }
  if (/@Supabase/i.test(u)) return { tool_calls: [call("tool_search", { query: "supabase migration schema" })] };
  if (/on the board/i.test(u)) return { tool_calls: [call("tool_search", { query: "put a task on the delegate board" })] };
  if (/<wake kind="routine"/.test(u)) return { content: "", tool_calls: [call("send_to_user", { text: "Standup in 5 minutes — here's your agenda." })] };
  if (/<wake kind="bot_message"/.test(u)) return { content: "Acknowledged the teammate." };
  if (/<wake kind="webhook"/.test(u)) return { tool_calls: [call("send_to_user", { text: "Heads up: the deploy failed.", urgency: "urgent" })] };
  if (/check my email/i.test(u)) return { tool_calls: [call("tool_search", { query: "gmail inbox email" })] };
  if (/email bob/i.test(u)) return { tool_calls: [call("tool_search", { query: "send email gmail" })] };
  if (/run ls/i.test(u)) return { tool_calls: [call("shell", { command: "ls /workspace" })] };
  if (/write a file/i.test(u)) return { tool_calls: [call("write_file", { path: "hello.md", content: "# Hello from shipwith\n" })] };
  if (/deploy/i.test(u)) return { tool_calls: [call("shell", { command: "npm publish" })] };
  if (/remind me/i.test(u)) return { tool_calls: [call("tool_search", { query: "schedule a recurring routine" })] };
  if (/ask @\w+/i.test(u)) return { tool_calls: [call("tool_search", { query: "message another bot" })] };
  if (/remember/i.test(u)) return { tool_calls: [call("memory_write", { scope: "core", content: "The human prefers short answers." })] };
  if (/research/i.test(u)) return { tool_calls: [call("tool_search", { query: "delegate to a sub-agent" })] };
  const images = Array.isArray(lastUser?.content) ? lastUser.content.filter((p) => p.type === "image_url") : [];
  if (images.length) return { content: `I can see ${images.length} image${images.length > 1 ? "s" : ""} at ${images.map((p) => new URL(p.image_url.url).pathname.split("/")[2]).join(", ")}.` };
  const plain = u.replace(/<\/?wake[^>]*>/g, "").trim();
  return { content: `Echo: ${plain.split("\n").pop()}` };
}

const server = http.createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, "http://x");
  const json = (code, obj) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(obj));
  };

  if (url.pathname === "/outbox") return json(200, outbox);
  if (url.pathname.startsWith("/supabase/")) return handleSupabase(req, url, raw, json);
  if (url.pathname === "/last-system") return json(200, { system: lastBotSystem });
  if (url.pathname.startsWith("/telegram/")) {
    const method = url.pathname.split("/").pop();
    const body = raw ? JSON.parse(raw) : {};
    outbox.push({ service: "telegram", method, body });
    if (method === "getMe") return json(200, { ok: true, result: { username: "shipwith_test_bot", first_name: "shipwith" } });
    return json(200, { ok: true, result: { message_id: outbox.length } });
  }
  if (url.pathname.startsWith("/slack/")) {
    const method = url.pathname.split("/").pop();
    outbox.push({ service: "slack", method, body: raw ? JSON.parse(raw) : {} });
    if (method === "auth.test") return json(200, { ok: true, team_id: "T1", user_id: "USHIPWITH", team: "Acme", user: "shipwith" });
    return json(200, { ok: true, ts: String(Date.now() / 1000) });
  }
  // Fake Google: OAuth token endpoint, userinfo, Gmail, Drive and Docs (GOOGLE_TEST_BASE=<this>/google).
  if (url.pathname.startsWith("/google/")) {
    const path = url.pathname.slice("/google".length);
    const authed = (req.headers.authorization ?? "").startsWith("Bearer ya29.fake");
    const form = Object.fromEntries(new URLSearchParams(raw));
    const record = (method, body) => outbox.push({ service: "google", method, body });
    if (path === "/token") {
      if (form.client_secret !== "test-client-secret") return json(401, { error: "invalid_client" });
      if (form.grant_type === "authorization_code" && form.code === "good-google-code") {
        return json(200, { access_token: "ya29.fake-1", refresh_token: "1//fake-refresh", expires_in: 3600, scope: "openid https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/documents" });
      }
      if (form.grant_type === "refresh_token" && form.refresh_token === "1//fake-refresh") return json(200, { access_token: "ya29.fake-2", expires_in: 3600 });
      return json(400, { error: "invalid_grant" });
    }
    if (path === "/revoke") {
      record("revoke", url.searchParams.get("token"));
      return json(200, {});
    }
    if (!authed) return json(401, { error: { message: "missing token" } });
    const b64 = (t) => Buffer.from(t).toString("base64url");
    const headers = [{ name: "From", value: "Alice <alice@example.com>" }, { name: "Subject", value: "October invoice" }, { name: "Date", value: "Thu, 15 Oct 2026 09:00:00 +0000" }, { name: "To", value: "e2e.user@gmail.test" }];
    if (path === "/userinfo") return json(200, { email: "e2e.user@gmail.test" });
    if (path === "/gmail/v1/users/me/messages" && req.method === "GET") return json(200, { messages: [{ id: "m1", threadId: "t1" }] });
    if (path === "/gmail/v1/users/me/messages/m1") {
      return json(200, { id: "m1", threadId: "t1", snippet: "The invoice for October is attached.", payload: { headers, mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", body: { data: b64("Hi, the invoice for October is attached.") } }] } });
    }
    if (path === "/gmail/v1/users/me/messages/send") {
      const body = JSON.parse(raw);
      record("gmail.send", { ...body, decoded: Buffer.from(body.raw, "base64url").toString("utf8") });
      return json(200, { id: "sent1", threadId: body.threadId ?? "t2" });
    }
    if (path === "/gmail/v1/users/me/drafts") return json(200, { id: "draft1" });
    if (path === "/drive/v3/files") return json(200, { files: [{ id: "doc1", name: "Plan", mimeType: "application/vnd.google-apps.document", modifiedTime: "2026-10-16T10:00:00Z", webViewLink: "https://docs.google.com/document/d/doc1/edit" }] });
    if (path === "/docs/v1/documents" && req.method === "POST") return json(200, { documentId: "doc1" });
    if (path.startsWith("/docs/v1/documents/doc1:batchUpdate")) {
      record("docs.batchUpdate", JSON.parse(raw));
      return json(200, {});
    }
    if (path === "/docs/v1/documents/doc1") return json(200, { title: "Plan", body: { content: [{ paragraph: { elements: [{ textRun: { content: "Ship shipwith.\n" } }] } }] } });
    return json(404, { error: { message: `fake google: no route ${req.method} ${path}` } });
  }
  // Bring-your-own-key: key introspection and the OAuth PKCE code exchange.
  if (url.pathname.endsWith("/key")) {
    return (req.headers.authorization ?? "").startsWith("Bearer sk-or-")
      ? json(200, { data: { label: "sk-or-v1-fak...e2e", limit: null, usage: 0.0123 } })
      : json(401, { error: { message: "Invalid API key" } });
  }
  if (url.pathname.endsWith("/auth/keys")) {
    const b = raw ? JSON.parse(raw) : {};
    return b.code === "good-code" && b.code_verifier && b.code_challenge_method === "S256"
      ? json(200, { key: "sk-or-v1-fake-oauth-key-9876" })
      : json(403, { error: { message: "Invalid code or code_verifier" } });
  }
  if (url.pathname.endsWith("/chat/completions")) {
    const body = JSON.parse(raw);
    const sys0 = text(body.messages?.[0]);
    if (/running on shipwith/.test(sys0)) lastBotSystem = sys0;
    const r = reply(body);
    if (r.delay) await new Promise((done) => setTimeout(done, r.delay));
    return json(200, {
      id: `gen-${Date.now()}`,
      model: body.model,
      choices: [{ index: 0, finish_reason: r.tool_calls ? "tool_calls" : "stop", message: { role: "assistant", content: r.content ?? "", tool_calls: r.tool_calls } }],
      usage: { prompt_tokens: 1200, completion_tokens: 40, prompt_tokens_details: { cached_tokens: 1000 }, cost: 0.00042 },
    });
  }
  json(404, { error: "not found" });
});

server.listen(port, () => console.log(`fake-openrouter (test fixture) on :${port}`));
