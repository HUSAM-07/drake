// The always-on computer: one per account, shared by every bot on the account
// (bots are workflow boundaries, not security boundaries).
//
// Production: a Cloudflare Container attached to this Durable Object. It sleeps after
// COMPUTER_SLEEP_AFTER_MINUTES of inactivity (snapshot → destroy) and wakes on the next
// tool call (start from snapshot), so an idle computer costs ~nothing.
//
// Local dev / no container configured: a "virtual" computer whose filesystem lives in
// this DO's SQLite and whose shell supports a safe built-in command set.
import { DurableObject } from "cloudflare:workers";
import type { ExecResult } from "@drake/core";
import type { Env } from "../env";

const dec = new TextDecoder();
const MAX_OUT = 64_000;

function clip(s: string): string {
  return s.length > MAX_OUT ? `${s.slice(0, MAX_OUT)}\n…[truncated ${s.length - MAX_OUT} chars]` : s;
}

function shQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

function normalize(path: string, cwd = "/workspace"): string {
  const abs = path.startsWith("/") ? path : `${cwd.replace(/\/$/, "")}/${path}`;
  const parts: string[] = [];
  for (const p of abs.split("/")) {
    if (!p || p === ".") continue;
    if (p === "..") parts.pop();
    else parts.push(p);
  }
  return `/${parts.join("/")}`;
}

export class Computer extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS vfs (path TEXT PRIMARY KEY, content TEXT NOT NULL, is_dir INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
  }

  private get container(): Container | undefined {
    return this.ctx.container;
  }

  get mode(): "container" | "virtual" {
    return this.container ? "container" : "virtual";
  }

  private kvGet(k: string): string | null {
    const r = this.sql.exec<{ v: string }>(`SELECT v FROM kv WHERE k = ?`, k).toArray();
    return r[0]?.v ?? null;
  }
  private kvSet(k: string, v: string | null): void {
    if (v == null) this.sql.exec(`DELETE FROM kv WHERE k = ?`, k);
    else this.sql.exec(`INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v);
  }

  // ------------------------------------------------------------- lifecycle

  private async wake(): Promise<void> {
    const c = this.container;
    if (!c) return;
    if (!c.running) {
      const snap = this.kvGet("snapshot");
      try {
        if (snap) c.start({ enableInternet: true, containerSnapshot: { id: snap } });
        else c.start({ enableInternet: true });
      } catch {
        // Snapshot unusable (expired / image changed): start clean.
        this.kvSet("snapshot", null);
        c.start({ enableInternet: true });
      }
      // Backstop: let the platform stop it if our alarm never fires.
      const mins = Number(this.env.COMPUTER_SLEEP_AFTER_MINUTES) || 15;
      await c.setInactivityTimeout((mins + 5) * 60_000).catch(() => {});
      this.kvSet("woke_at", String(Date.now()));
    }
    this.touch();
  }

  private touch(): void {
    this.kvSet("last_active", String(Date.now()));
    const mins = Number(this.env.COMPUTER_SLEEP_AFTER_MINUTES) || 15;
    this.ctx.storage.setAlarm(Date.now() + mins * 60_000);
  }

  async alarm(): Promise<void> {
    const c = this.container;
    if (!c || !c.running) return;
    const mins = Number(this.env.COMPUTER_SLEEP_AFTER_MINUTES) || 15;
    const last = Number(this.kvGet("last_active") ?? 0);
    if (Date.now() - last < mins * 60_000 - 1000) {
      this.ctx.storage.setAlarm(last + mins * 60_000);
      return;
    }
    await this.sleep();
  }

  /** Snapshot the machine and stop it. The next tool call wakes it from the snapshot. */
  async sleep(): Promise<{ snapshot: string | null }> {
    const c = this.container;
    if (!c || !c.running) return { snapshot: this.kvGet("snapshot") };
    let id: string | null = null;
    try {
      const snap = await c.snapshotContainer({ name: `drake-${Date.now()}` });
      id = snap.id;
      this.kvSet("snapshot", id);
    } catch {
      // Snapshots unavailable: the platform inactivity timeout still stops the container.
    }
    await c.destroy().catch(() => {});
    this.kvSet("slept_at", String(Date.now()));
    return { snapshot: id };
  }

  async status(): Promise<{ provider: string; state: "running" | "sleeping" | "unknown"; detail?: string }> {
    const c = this.container;
    if (!c) return { provider: "virtual", state: "running", detail: "Virtual computer (no container configured): files persist, shell supports built-ins only." };
    return {
      provider: "cloudflare-container",
      state: c.running ? "running" : "sleeping",
      detail: c.running ? `awake since ${new Date(Number(this.kvGet("woke_at") ?? Date.now())).toISOString()}` : "sleeping — wakes on the next tool call",
    };
  }

  // ------------------------------------------------------------- operations

  async exec(command: string, opts: { cwd?: string; timeoutMs?: number } = {}): Promise<ExecResult> {
    const c = this.container;
    if (!c) return this.virtualExec(command, opts.cwd ?? "/workspace");
    await this.wake();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 120_000);
    try {
      const proc = await c.exec(["bash", "-lc", command], { cwd: opts.cwd ?? "/workspace", signal: ctrl.signal, stdout: "pipe", stderr: "pipe" });
      const out = await proc.output();
      return { stdout: clip(dec.decode(out.stdout)), stderr: clip(dec.decode(out.stderr)), exitCode: out.exitCode };
    } catch (err) {
      if (ctrl.signal.aborted) return { stdout: "", stderr: `Timed out after ${opts.timeoutMs ?? 120_000}ms`, exitCode: 124 };
      throw err;
    } finally {
      clearTimeout(timer);
      this.touch();
    }
  }

  async readFile(path: string): Promise<string> {
    const p = normalize(path);
    if (!this.container) {
      const row = this.sql.exec<{ content: string; is_dir: number }>(`SELECT content, is_dir FROM vfs WHERE path = ?`, p).toArray()[0];
      if (!row) throw new Error(`No such file: ${p}`);
      if (row.is_dir) throw new Error(`${p} is a directory`);
      return row.content;
    }
    const r = await this.exec(`cat -- ${shQuote(p)}`);
    if (r.exitCode !== 0) throw new Error(r.stderr.trim() || `cannot read ${p}`);
    return r.stdout;
  }

  async writeFile(path: string, content: string): Promise<void> {
    const p = normalize(path);
    if (!this.container) {
      this.ensureDirs(p.slice(0, p.lastIndexOf("/")) || "/");
      this.sql.exec(
        `INSERT INTO vfs (path, content, is_dir, updated_at) VALUES (?, ?, 0, ?) ON CONFLICT(path) DO UPDATE SET content = excluded.content, is_dir = 0, updated_at = excluded.updated_at`,
        p,
        content,
        Date.now(),
      );
      return;
    }
    await this.wake();
    const dir = p.slice(0, p.lastIndexOf("/")) || "/";
    const body = new Blob([content]).stream();
    const proc = await this.container!.exec(["bash", "-c", `mkdir -p ${shQuote(dir)} && cat > ${shQuote(p)}`], { stdin: body, stdout: "pipe", stderr: "pipe" });
    const out = await proc.output();
    this.touch();
    if (out.exitCode !== 0) throw new Error(dec.decode(out.stderr).trim() || `cannot write ${p}`);
  }

  async listFiles(path: string): Promise<{ name: string; type: "file" | "dir"; size?: number }[]> {
    const p = normalize(path || "/workspace");
    if (!this.container) {
      const prefix = p === "/" ? "/" : `${p}/`;
      const rows = this.sql
        .exec<{ path: string; is_dir: number; size: number }>(`SELECT path, is_dir, length(content) AS size FROM vfs WHERE path LIKE ? ORDER BY path`, `${prefix}%`)
        .toArray();
      return rows
        .filter((r) => !r.path.slice(prefix.length).includes("/"))
        .map((r) => ({ name: r.path.slice(prefix.length), type: r.is_dir ? ("dir" as const) : ("file" as const), size: r.is_dir ? undefined : r.size }));
    }
    const r = await this.exec(`find ${shQuote(p)} -mindepth 1 -maxdepth 1 -printf '%y\\t%s\\t%f\\n' | sort -k3`);
    if (r.exitCode !== 0) throw new Error(r.stderr.trim() || `cannot list ${p}`);
    return r.stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [t, size, name] = line.split("\t");
        return { name, type: t === "d" ? ("dir" as const) : ("file" as const), size: t === "d" ? undefined : Number(size) };
      });
  }

  // ------------------------------------------------------------- virtual mode

  private ensureDirs(dir: string): void {
    let cur = "";
    for (const part of dir.split("/").filter(Boolean)) {
      cur += `/${part}`;
      this.sql.exec(`INSERT OR IGNORE INTO vfs (path, content, is_dir, updated_at) VALUES (?, '', 1, ?)`, cur, Date.now());
    }
  }

  private virtualExec(command: string, cwd: string): ExecResult {
    const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });
    const fail = (stderr: string, code = 1): ExecResult => ({ stdout: "", stderr, exitCode: code });
    if (/[|;&`$<>]/.test(command.replace(/>>?\s*\S+\s*$/, ""))) {
      return fail("The virtual computer supports single built-in commands only (ls, cat, echo, pwd, mkdir, rm, wc, date, touch, head, tail). Configure the Cloudflare Container computer for a full shell.", 2);
    }
    const redirect = command.match(/^(.*?)\s*(>>?)\s*(\S+)\s*$/);
    const [line, op, target] = redirect ? [redirect[1], redirect[2], redirect[3]] : [command, null, null];
    const args = (line.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((a) => a.replace(/^["']|["']$/g, ""));
    const cmd = args.shift() ?? "";
    let res: ExecResult;
    try {
      switch (cmd) {
        case "pwd":
          res = ok(`${cwd}\n`);
          break;
        case "echo":
          res = ok(`${args.join(" ")}\n`);
          break;
        case "date":
          res = ok(`${new Date().toUTCString()}\n`);
          break;
        case "whoami":
          res = ok("drake\n");
          break;
        case "ls": {
          const dir = args.filter((a) => !a.startsWith("-"))[0] ?? cwd;
          const items = this.listFilesSync(normalize(dir, cwd));
          res = ok(items.map((i) => (i.type === "dir" ? `${i.name}/` : i.name)).join("\n") + (items.length ? "\n" : ""));
          break;
        }
        case "cat":
        case "head":
        case "tail": {
          const files = args.filter((a) => !a.startsWith("-"));
          const out: string[] = [];
          for (const f of files) {
            const row = this.sql.exec<{ content: string }>(`SELECT content FROM vfs WHERE path = ? AND is_dir = 0`, normalize(f, cwd)).toArray()[0];
            if (!row) return fail(`${cmd}: ${f}: No such file or directory`);
            const lines = row.content.split("\n");
            out.push(cmd === "head" ? lines.slice(0, 10).join("\n") : cmd === "tail" ? lines.slice(-10).join("\n") : row.content);
          }
          res = ok(out.join(""));
          break;
        }
        case "wc": {
          const f = args.filter((a) => !a.startsWith("-"))[0];
          const row = f ? this.sql.exec<{ content: string }>(`SELECT content FROM vfs WHERE path = ?`, normalize(f, cwd)).toArray()[0] : null;
          if (!row) return fail(`wc: ${f}: No such file`);
          res = ok(`${row.content.split("\n").length - 1} ${row.content.split(/\s+/).filter(Boolean).length} ${row.content.length} ${f}\n`);
          break;
        }
        case "mkdir":
          for (const d of args.filter((a) => !a.startsWith("-"))) this.ensureDirs(normalize(d, cwd));
          res = ok("");
          break;
        case "touch":
          for (const f of args) {
            const p = normalize(f, cwd);
            this.ensureDirs(p.slice(0, p.lastIndexOf("/")));
            this.sql.exec(`INSERT OR IGNORE INTO vfs (path, content, is_dir, updated_at) VALUES (?, '', 0, ?)`, p, Date.now());
          }
          res = ok("");
          break;
        case "rm":
          for (const f of args.filter((a) => !a.startsWith("-"))) {
            const p = normalize(f, cwd);
            this.sql.exec(`DELETE FROM vfs WHERE path = ? OR path LIKE ?`, p, `${p}/%`);
          }
          res = ok("");
          break;
        default:
          return fail(`${cmd}: not available on the virtual computer. Configure the Cloudflare Container computer for a full Linux shell.`, 127);
      }
    } catch (err) {
      return fail((err as Error).message);
    }
    if (op && target && res.exitCode === 0) {
      const p = normalize(target, cwd);
      const prev = op === ">>" ? (this.sql.exec<{ content: string }>(`SELECT content FROM vfs WHERE path = ?`, p).toArray()[0]?.content ?? "") : "";
      this.ensureDirs(p.slice(0, p.lastIndexOf("/")));
      this.sql.exec(
        `INSERT INTO vfs (path, content, is_dir, updated_at) VALUES (?, ?, 0, ?) ON CONFLICT(path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
        p,
        prev + res.stdout,
        Date.now(),
      );
      return ok("");
    }
    return res;
  }

  private listFilesSync(p: string) {
    const prefix = p === "/" ? "/" : `${p}/`;
    return this.sql
      .exec<{ path: string; is_dir: number }>(`SELECT path, is_dir FROM vfs WHERE path LIKE ? ORDER BY path`, `${prefix}%`)
      .toArray()
      .filter((r) => !r.path.slice(prefix.length).includes("/"))
      .map((r) => ({ name: r.path.slice(prefix.length), type: r.is_dir ? "dir" : "file" }));
  }
}
