#!/usr/bin/env node
// TEST FIXTURE — a scripted stand-in for OpenRouter's /chat/completions, used only by
// scripts/e2e.mjs to exercise the real server end-to-end without network access or
// API spend. It is never used in production; point OPENROUTER_BASE_URL at
// https://openrouter.ai/api/v1 for real inference.
//
// It also fakes the Telegram Bot API and Slack Web API (under /telegram and /slack) and
// records every outbound connector call so the e2e test can assert on deliveries.
import http from "node:http";

const port = Number(process.env.PORT ?? 8790);
const outbox = [];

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

  if (last?.role === "tool") {
    const r = text(last);
    if (has("create_routine") && /remind me/i.test(u) && !msgs.some((m) => m.tool_calls?.some((c) => c.function.name === "create_routine"))) {
      return { tool_calls: [call("create_routine", { name: "standup", cron: "0 9 * * 1-5", prompt: "Remind the human about standup" })] };
    }
    if (has("send_to_bot") && /ask @(\w+)/i.test(u) && !msgs.some((m) => m.tool_calls?.some((c) => c.function.name === "send_to_bot"))) {
      return { tool_calls: [call("send_to_bot", { handle: u.match(/ask @(\w+)/i)[1], text: "Can you look into this?" })] };
    }
    return { content: `Done. ${r.split("\n")[0].slice(0, 120)}` };
  }
  if (/<wake kind="routine"/.test(u)) return { content: "", tool_calls: [call("send_to_user", { text: "Standup in 5 minutes — here's your agenda." })] };
  if (/<wake kind="bot_message"/.test(u)) return { content: "Acknowledged the teammate." };
  if (/<wake kind="webhook"/.test(u)) return { tool_calls: [call("send_to_user", { text: "Heads up: the deploy failed.", urgency: "urgent" })] };
  if (/run ls/i.test(u)) return { tool_calls: [call("shell", { command: "ls /workspace" })] };
  if (/write a file/i.test(u)) return { tool_calls: [call("write_file", { path: "hello.md", content: "# Hello from Drake\n" })] };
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
  if (url.pathname.startsWith("/telegram/")) {
    const method = url.pathname.split("/").pop();
    const body = raw ? JSON.parse(raw) : {};
    outbox.push({ service: "telegram", method, body });
    if (method === "getMe") return json(200, { ok: true, result: { username: "drake_test_bot", first_name: "Drake" } });
    return json(200, { ok: true, result: { message_id: outbox.length } });
  }
  if (url.pathname.startsWith("/slack/")) {
    const method = url.pathname.split("/").pop();
    outbox.push({ service: "slack", method, body: raw ? JSON.parse(raw) : {} });
    if (method === "auth.test") return json(200, { ok: true, team_id: "T1", user_id: "UDRAKE", team: "Acme", user: "drake" });
    return json(200, { ok: true, ts: String(Date.now() / 1000) });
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
    const r = reply(body);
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
