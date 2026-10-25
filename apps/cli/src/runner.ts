// `shipwith runner`: runs coding agents on this machine, the way T3 Code does. It starts your own
// installed, signed-in `claude` and `codex` (your Claude plan or ChatGPT plan, or their API keys),
// in git worktrees under ~/.shipwith, and streams what they do to shipwith. Your agent credentials
// never leave this machine; shipwith only sends a short-lived token for the repo it's working on.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir, hostname, platform } from "node:os";
import { join } from "node:path";
import { defaultDrivers, runCodingJob, splitLines, type CodingJob, type ProcessHandle, type ProcessHost, type RunnerMessage, type ServerToRunner } from "@shipwith/core";
import { saveConfig, type Config } from "./client";

const STDERR_KEEP = 8000;

/** ProcessHost on this machine (child_process). */
export function nodeHost(baseEnv: NodeJS.ProcessEnv = process.env): ProcessHost {
  return {
    kind: "node",
    async spawn(command, args, opts = {}): Promise<ProcessHandle> {
      const child = spawn(command, args, { cwd: opts.cwd, env: { ...baseEnv, ...opts.env }, stdio: ["pipe", "pipe", "pipe"] });
      let stderr = "";
      child.stderr.setEncoding("utf8").on("data", (d: string) => (stderr = (stderr + d).slice(-STDERR_KEEP)));
      child.stdout.setEncoding("utf8");
      const exited = new Promise<number>((resolve) => {
        child.on("error", (err) => {
          stderr += `\n${err.message}`;
          resolve(127);
        });
        child.on("close", (code) => resolve(code ?? 1));
      });
      return {
        lines: splitLines(child.stdout as AsyncIterable<string>),
        write: (line) => new Promise((resolve, reject) => child.stdin.write(`${line}\n`, (err) => (err ? reject(err) : resolve()))),
        closeStdin: async () => void child.stdin.end(),
        kill: async () => void child.kill("SIGTERM"),
        exited,
        stderr: () => stderr,
      };
    },
    exec(command, opts = {}) {
      return new Promise((resolve) => {
        // Not a login shell: the runner uses the PATH it was started with (a profile could reorder it).
        const child = spawn("bash", ["-c", command], { cwd: opts.cwd, env: { ...baseEnv, ...opts.env } });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => (stdout += d));
        child.stderr.on("data", (d) => (stderr += d));
        const timer = opts.timeoutMs ? setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs) : null;
        child.on("error", (err) => resolve({ stdout, stderr: `${stderr}${err.message}`, exitCode: 127 }));
        child.on("close", (code) => {
          if (timer) clearTimeout(timer);
          resolve({ stdout, stderr, exitCode: code ?? 1 });
        });
      });
    },
    readFileBase64: async (path) => (await readFile(path)).toString("base64"),
  };
}

export interface RunnerOptions {
  cfg: Config;
  name?: string;
  root?: string;
  log?: (line: string) => void;
}

/** Connects to shipwith and runs the jobs it sends until the process is stopped. */
export async function runRunner(opts: RunnerOptions): Promise<never> {
  const { cfg } = opts;
  const log = opts.log ?? ((l) => console.log(l));
  if (!cfg.token) throw new Error("Not logged in. Run: shipwith login");
  if (!cfg.runnerId) {
    cfg.runnerId = `rnr_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    saveConfig(cfg);
  }
  const root = opts.root ?? process.env.SHIPWITH_RUNNER_ROOT ?? join(homedir(), ".shipwith");
  const name = opts.name ?? hostname();
  const host = nodeHost();
  const drivers = defaultDrivers();
  const running = new Map<string, AbortController>();
  let backoff = 1000;

  const probe = async () => Promise.all(drivers.forHost("node").map(async (d) => ({ id: d.id, status: await d.probe(host) })));

  for (;;) {
    const url = `${cfg.server.replace(/^http/, "ws")}/api/runner?token=${encodeURIComponent(cfg.token)}&runner=${encodeURIComponent(cfg.runnerId)}`;
    await new Promise<void>((resolve) => {
      const ws = new WebSocket(url);
      const send = (m: RunnerMessage) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
      };
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      ws.addEventListener("open", async () => {
        backoff = 1000;
        const found = await probe();
        send({ type: "hello", runnerId: cfg.runnerId!, name, platform: platform(), version: "1", drivers: found });
        log(`Connected to ${cfg.server} as runner "${name}".`);
        for (const d of found) log(`  ${drivers.get(d.id).label}: ${d.status.installed ? `${d.status.version ?? "installed"}${d.status.signedIn ? `, signed in${d.status.account ? ` (${d.status.account})` : ""}` : d.status.signedIn === false ? ", not signed in" : ""}` : "not installed"}`);
        log("Waiting for work. Leave this running; Ctrl+C to stop.");
        heartbeat = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"type":"ping"}'), 25_000);
      });
      ws.addEventListener("message", async (ev) => {
        let m: ServerToRunner;
        try {
          m = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (m.type === "probe") send({ type: "hello", runnerId: cfg.runnerId!, name, platform: platform(), version: "1", drivers: await probe() });
        if (m.type === "cancel") running.get(m.jobId)?.abort();
        if (m.type === "job") void runJob(m.job, send);
      });
      ws.addEventListener("close", () => {
        if (heartbeat) clearInterval(heartbeat);
        resolve();
      });
      ws.addEventListener("error", () => {
        // close follows
      });
    });
    log(`Disconnected. Reconnecting in ${Math.round(backoff / 1000)}s…`);
    await new Promise((r) => setTimeout(r, backoff));
    backoff = Math.min(backoff * 2, 30_000);
  }

  async function runJob(job: CodingJob, send: (m: RunnerMessage) => void) {
    const ctrl = new AbortController();
    running.set(job.jobId, ctrl);
    log(`→ ${job.op} for ${job.repo.fullName} (${job.branch})`);
    const result = await runCodingJob(job, { host, root, drivers, signal: ctrl.signal, emit: (event) => send({ type: "event", jobId: job.jobId, event }) });
    running.delete(job.jobId);
    if (result.artifact) {
      // Builds can be megabytes; WebSocket messages can't. Upload it and send the key.
      try {
        const res = await fetch(`${cfg.server}/api/runner/artifacts/${job.jobId}`, { method: "POST", headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" }, body: JSON.stringify(result.artifact) });
        if (!res.ok) throw new Error(`upload failed (${res.status})`);
        result.artifactKey = ((await res.json()) as { key: string }).key;
      } catch (err) {
        result.ok = false;
        result.error = `Couldn't upload the build: ${(err as Error).message}`;
      }
      delete result.artifact;
    }
    log(result.ok ? `✓ ${job.op} done` : `✗ ${job.op} failed: ${result.error?.split("\n")[0]}`);
    send({ type: "result", jobId: job.jobId, result });
  }
}
