import { generateKeyPairSync, createVerify } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  appJwt,
  appLabel,
  canMove,
  Channel,
  claudeCodeDriver,
  codexDriver,
  collectTurn,
  github,
  hmacHex,
  mapClaudeLine,
  scriptName,
  shipwithCloudflare,
  vercel,
  type AgentEvent,
  type ProcessHandle,
  type ProcessHost,
} from "../src";

/** A host whose processes are scripted: `script(cmd, args, write)` feeds stdout lines. */
function fakeHost(script: (cmd: string, args: string[], proc: { out: Channel<string>; onWrite: (fn: (line: string) => void) => void }) => void, execs: Record<string, { stdout: string; exitCode?: number }> = {}): ProcessHost & { spawned: { cmd: string; args: string[] }[] } {
  const spawned: { cmd: string; args: string[] }[] = [];
  return {
    kind: "fake",
    spawned,
    async spawn(cmd, args) {
      spawned.push({ cmd, args });
      const out = new Channel<string>();
      let writer: (line: string) => void = () => {};
      let resolveExit!: (n: number) => void;
      const exited = new Promise<number>((r) => (resolveExit = r));
      const handle: ProcessHandle = {
        lines: {
          async *[Symbol.asyncIterator]() {
            for await (const l of out) yield l;
            resolveExit(0);
          },
        },
        write: async (line) => writer(line),
        closeStdin: async () => out.close(),
        kill: async () => out.close(),
        exited,
        stderr: () => "",
      };
      queueMicrotask(() => script(cmd, args, { out, onWrite: (fn) => (writer = fn) }));
      return handle;
    },
    async exec(command) {
      const hit = Object.entries(execs).find(([k]) => command.startsWith(k));
      return hit ? { stdout: hit[1].stdout, stderr: "", exitCode: hit[1].exitCode ?? 0 } : { stdout: "", stderr: "not scripted", exitCode: 127 };
    },
    async readFileBase64() {
      return "";
    },
  };
}

const CLAUDE_TRANSCRIPT = [
  { type: "system", subtype: "init", session_id: "sess_1", model: "claude-opus-5-5", tools: ["Bash"] },
  { type: "assistant", message: { id: "msg_1", content: [{ type: "text", text: "Looking at the tests." }, { type: "tool_use", id: "tu_1", name: "Bash", input: { command: "npm test" } }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "tu_1", content: "3 passed", is_error: false }] } },
  { type: "assistant", message: { id: "msg_2", content: [{ type: "tool_use", id: "tu_2", name: "Edit", input: { file_path: "src/app.ts" } }, { type: "tool_use", id: "tu_3", name: "TodoWrite", input: { todos: [{ content: "Fix it", status: "completed" }] } }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "tu_2", content: [{ type: "text", text: "ok" }] }] } },
  { type: "result", subtype: "success", is_error: false, result: "Fixed the checkout bug.", session_id: "sess_1", total_cost_usd: 0.42, usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 1000, cache_creation_input_tokens: 10 } },
];

describe("claude-code driver", () => {
  it("maps stream-json to normalised events", () => {
    const items = new Map();
    const events = CLAUDE_TRANSCRIPT.flatMap((m) => mapClaudeLine(JSON.stringify(m), items).events);
    expect(events[0]).toEqual({ type: "session.updated", sessionId: "sess_1", model: "claude-opus-5-5" });
    expect(events).toContainEqual({ type: "item.updated", id: "tu_1", kind: "command", name: "Bash", detail: "npm test", status: "running" });
    expect(events).toContainEqual({ type: "item.updated", id: "tu_1", kind: "command", name: "Bash", detail: "npm test", status: "done", output: "3 passed" });
    expect(events).toContainEqual({ type: "item.updated", id: "tu_2", kind: "file_change", name: "Edit", detail: "src/app.ts", status: "done", output: "ok" });
    expect(events).toContainEqual({ type: "plan.updated", steps: [{ text: "Fix it", status: "completed" }] });
    expect(events).toContainEqual({ type: "usage.updated", tokensIn: 1110, tokensOut: 50, cachedTokens: 1000, costUsd: 0.42 });
    expect(events.at(-1)).toEqual({ type: "turn.terminal", status: "completed", result: "Fixed the checkout bug." });
  });

  it("runs a plan turn read-only, then resumes the session for the build turn", async () => {
    const host = fakeHost((_c, _a, { out }) => {
      for (const m of CLAUDE_TRANSCRIPT) out.push(JSON.stringify(m));
      out.close();
    });
    const session = claudeCodeDriver.openSession({ host, cwd: "/w" });
    const plan = await collectTurn(session.runTurn({ prompt: "spec it", mode: "plan" }));
    expect(plan.status).toBe("completed");
    expect(session.sessionId).toBe("sess_1");
    await collectTurn(session.runTurn({ prompt: "build it", mode: "build" }));
    expect(host.spawned[0].args).toEqual(expect.arrayContaining(["-p", "spec it", "--output-format", "stream-json", "--permission-mode", "plan"]));
    expect(host.spawned[1].args).toEqual(expect.arrayContaining(["--permission-mode", "acceptEdits", "--resume", "sess_1"]));
  });

  it("fails the turn when the binary exits without a result", async () => {
    const host = fakeHost((_c, _a, { out }) => out.close());
    const turn = await collectTurn(claudeCodeDriver.openSession({ host, cwd: "/w" }).runTurn({ prompt: "x", mode: "build" }));
    expect(turn.status).toBe("failed");
  });

  it("probes the binary and its sign-in without reading credentials", async () => {
    const host = fakeHost(() => {}, { "claude --version": { stdout: "2.1.0 (Claude Code)" }, "claude auth status": { stdout: '{"loggedIn":true,"email":"me@example.com"}' } });
    expect(await claudeCodeDriver.probe(host)).toEqual({ installed: true, version: "2.1.0", signedIn: true, account: "me@example.com" });
  });
});

describe("codex driver", () => {
  /** A scripted app-server: answers initialize/thread/start/turn/start and streams a turn. */
  function appServer(opts: { askApproval?: boolean } = {}) {
    const seen: any[] = [];
    const host = fakeHost((_c, _a, { out, onWrite }) => {
      onWrite((line) => {
        const m = JSON.parse(line);
        seen.push(m);
        if (m.method === "initialize") out.push(JSON.stringify({ id: m.id, result: { userAgent: "codex" } }));
        if (m.method === "thread/start") out.push(JSON.stringify({ id: m.id, result: { thread: { id: "thr_1" } } }));
        if (m.method === "turn/start") {
          out.push(JSON.stringify({ id: m.id, result: { turn: { id: "turn_1", status: "inProgress" } } }));
          out.push(JSON.stringify({ method: "turn/started", params: { threadId: "thr_1", turn: { id: "turn_1" } } }));
          out.push(JSON.stringify({ method: "item/started", params: { item: { type: "commandExecution", id: "c1", command: ["npm", "test"], status: "inProgress" } } }));
          if (opts.askApproval) out.push(JSON.stringify({ id: 99, method: "item/commandExecution/requestApproval", params: { itemId: "c1", command: "npm test" } }));
          else finish();
        }
        if (m.id === 99 && m.result) finish();
        function finish() {
          out.push(JSON.stringify({ method: "item/completed", params: { item: { type: "commandExecution", id: "c1", command: ["npm", "test"], status: "completed", aggregatedOutput: "ok" } } }));
          out.push(JSON.stringify({ method: "item/completed", params: { item: { type: "agentMessage", id: "a1", text: "All green." } } }));
          out.push(JSON.stringify({ method: "thread/tokenUsage/updated", params: { tokenUsage: { total: { inputTokens: 900, cachedInputTokens: 400, outputTokens: 80 } } } }));
          out.push(JSON.stringify({ method: "turn/completed", params: { turn: { id: "turn_1", status: "completed" } } }));
        }
      });
    });
    return { host, seen };
  }

  it("drives app-server over JSON-RPC and normalises the turn", async () => {
    const { host, seen } = appServer();
    const events: AgentEvent[] = [];
    const session = codexDriver.openSession({ host, cwd: "/w" });
    const turn = await collectTurn(session.runTurn({ prompt: "do it", mode: "build" }), (e) => void events.push(e));
    await session.close();
    expect(seen.map((m) => m.method).filter(Boolean)).toEqual(["initialize", "initialized", "thread/start", "turn/start"]);
    expect(seen.find((m) => m.method === "turn/start").params).toMatchObject({ threadId: "thr_1", input: [{ type: "text", text: "do it" }], sandboxPolicy: { type: "workspaceWrite" } });
    expect(session.sessionId).toBe("thr_1");
    expect(events).toContainEqual({ type: "item.updated", id: "c1", kind: "command", name: "shell", detail: "npm test", status: "done", output: "ok" });
    expect(events).toContainEqual({ type: "usage.updated", tokensIn: 900, tokensOut: 80, cachedTokens: 400, costUsd: null });
    expect(turn).toMatchObject({ status: "completed", result: "All green." });
  });

  it("accepts approval requests in build turns", async () => {
    const { host, seen } = appServer({ askApproval: true });
    const events: AgentEvent[] = [];
    const turn = await collectTurn(codexDriver.openSession({ host, cwd: "/w" }).runTurn({ prompt: "x", mode: "build" }), (e) => void events.push(e));
    expect(seen.find((m) => m.id === 99)).toEqual({ id: 99, result: { decision: "accept" } });
    expect(events).toContainEqual({ type: "request.updated", id: "c1", kind: "command", detail: "npm test", status: "accepted" });
    expect(turn.status).toBe("completed");
  });

  it("is a local-only driver (no hosted app-server)", () => {
    expect(codexDriver.capabilities.hosts).toEqual(["node"]);
    expect(claudeCodeDriver.capabilities.hosts).toContain("container");
  });
});

describe("github source control", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

  it("signs an RS256 app JWT from a PKCS#1 key", async () => {
    const jwt = await appJwt("12345", privateKey, 1_700_000_000_000);
    const [h, p, s] = jwt.split(".");
    const verify = createVerify("RSA-SHA256");
    verify.update(`${h}.${p}`);
    expect(verify.verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toEqual({ iat: 1_699_999_940, exp: 1_700_000_480, iss: "12345" });
  });

  it("mints installation tokens, opens PRs and verifies webhooks", async () => {
    const calls: { url: string; auth: string; body?: any }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      calls.push({ url, auth: headers.authorization, body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith("/access_tokens")) return Response.json({ token: "ghs_x", expires_at: new Date(Date.now() + 3600e3).toISOString() });
      if (url.endsWith("/pulls")) return Response.json({ number: 7, html_url: "https://github.com/o/r/pull/7", state: "open", head: { ref: "shipwith/x", sha: "abc" } }, { status: 201 });
      return Response.json({ message: "Not Found" }, { status: 404 });
    }) as typeof fetch;
    const gh = github({ appId: "1", slug: "shipwith", privateKey, webhookSecret: "s3cret", apiBase: "https://gh.test", fetch: fake });
    const pr = await gh.openPullRequest({ installationId: "42", repo: "o/r", head: "shipwith/x", base: "main", title: "T", body: "B" });
    expect(pr).toMatchObject({ number: 7, url: "https://github.com/o/r/pull/7", merged: false, headBranch: "shipwith/x" });
    expect(calls[0].auth).toMatch(/^Bearer ey/);
    expect(calls[1]).toMatchObject({ url: "https://gh.test/repos/o/r/pulls", auth: "token ghs_x", body: { head: "shipwith/x", base: "main" } });
    const body = JSON.stringify({ action: "closed", pull_request: { number: 7, merged: true, merge_commit_sha: "m1", head: { ref: "shipwith/x" } }, repository: { full_name: "o/r" } });
    expect(await gh.verifyWebhook(`sha256=${await hmacHex("s3cret", body)}`, body)).toBe(true);
    expect(await gh.verifyWebhook(`sha256=${"0".repeat(64)}`, body)).toBe(false);
    expect(gh.parseWebhook("pull_request", JSON.parse(body))).toEqual({ type: "pr.closed", repo: "o/r", number: 7, merged: true, mergeSha: "m1", headBranch: "shipwith/x" });
    expect(gh.authedCloneUrl({ cloneUrl: "https://github.com/o/r.git" }, "ghs_x")).toBe("https://x-access-token:ghs_x@github.com/o/r.git");
  });
});

describe("deploy targets", () => {
  it("uploads a static site to Workers for Platforms through an assets session", async () => {
    const calls: { url: string; method: string; auth: string; form?: FormData }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method ?? "GET", auth: (init.headers as Record<string, string>).authorization, form: init.body instanceof FormData ? init.body : undefined });
      if (url.endsWith("/assets-upload-session")) {
        const manifest = JSON.parse(String(init.body)).manifest;
        return Response.json({ success: true, result: { jwt: "session-jwt", buckets: [Object.values(manifest).map((m: any) => m.hash)] } });
      }
      if (url.includes("/workers/assets/upload")) return Response.json({ success: true, result: { jwt: "completion-jwt" } });
      return Response.json({ success: true, result: {} });
    }) as typeof fetch;
    const target = shipwithCloudflare({ accountId: "acc", apiToken: "cf-token", namespace: "shipwith-apps", appsDomain: "apps.shipwith.si", apiBase: "https://cf.test", fetch: fake });
    const artifact = { kind: "assets" as const, compatibilityDate: "2026-10-01", files: [{ path: "index.html", base64: btoa("<h1>hi</h1>") }] };
    const res = await target.preview({ app: { slug: "todo", repo: "o/todo" }, branch: "b", sha: "s", prNumber: 3, artifact, vars: { SUPABASE_URL: "https://x.supabase.co" } });
    expect(res).toEqual({ status: "ready", url: "https://todo-pr-3.apps.shipwith.si" });
    expect(calls[1]).toMatchObject({ url: "https://cf.test/accounts/acc/workers/assets/upload?base64=true", auth: "Bearer session-jwt" });
    const put = calls[2];
    expect(put).toMatchObject({ url: "https://cf.test/accounts/acc/workers/dispatch/namespaces/shipwith-apps/scripts/a-todo-pr-3", method: "PUT", auth: "Bearer cf-token" });
    const metadata = JSON.parse(await (put.form!.get("metadata") as Blob).text());
    expect(metadata).toMatchObject({ main_module: "index.js", assets: { jwt: "completion-jwt" } });
    expect(metadata.bindings).toEqual(expect.arrayContaining([{ type: "assets", name: "ASSETS" }, { type: "plain_text", name: "SUPABASE_URL", text: "https://x.supabase.co" }]));
    expect(appLabel("todo-pr-3.apps.shipwith.si", "apps.shipwith.si")).toBe("todo-pr-3");
    expect(scriptName("todo-pr-3")).toBe("a-todo-pr-3");
    expect(appLabel("evil.com", "apps.shipwith.si")).toBeNull();
  });

  it("links a Vercel project and reads the preview for the PR's commit", async () => {
    const fake = (async (url: string, init: RequestInit) => {
      if (url.includes("/v9/projects/")) return Response.json({ error: { code: "not_found" } }, { status: 404 });
      if (url.endsWith("/v10/projects") && init.method === "POST") return Response.json({ id: "prj_1", name: "todo" });
      if (url.includes("/v6/deployments")) return Response.json({ deployments: [{ url: "todo-git-x.vercel.app", readyState: "READY", meta: { githubCommitSha: "abc", githubCommitRef: "shipwith/x" } }] });
      return Response.json({}, { status: 500 });
    }) as typeof fetch;
    const v = vercel({ token: "vt", apiBase: "https://v.test", fetch: fake });
    expect(await v.preview({ app: { slug: "todo", repo: "o/todo" }, branch: "shipwith/x", sha: "abc", prNumber: 1 })).toEqual({ status: "ready", url: "https://todo-git-x.vercel.app" });
  });
});

describe("coding stages", () => {
  it("only allows the pipeline's transitions", () => {
    expect(canMove("spec_review", "implementing")).toBe(true);
    expect(canMove("spec_review", "drafting_spec")).toBe(true);
    expect(canMove("drafting_spec", "pr_review")).toBe(false);
    expect(canMove("deployed", "implementing")).toBe(false);
    expect(canMove("failed", "implementing")).toBe(true);
  });
});
