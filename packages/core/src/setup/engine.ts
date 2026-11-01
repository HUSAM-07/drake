// The setup engine: works through recipes one at a time, the same way in the Mac app (main process)
// and in `shipwith setup`. For each step it checks first and skips what's done, installs with the
// first method the machine can run, retries network failures (5 s, 30 s, 2 min), re-reads PATH,
// then opens the vendor's sign-in and waits until the CLI reports it's signed in. Its state is
// saved after every change, so a restart resumes where it was. The host supplies the side effects.
import type { AuthState } from "../runtime/types";
import { classifyInstallFailure, failureMessage, missingToolsHint, pickInstall, setupRecipe, type InstallMethod, type SetupRecipe, type SetupRecipeId } from "./recipes";

export type SetupPhase = "queued" | "checking" | "installing" | "retrying" | "signing-in" | "done" | "failed" | "needs-sign-in";

export interface SetupStepState {
  id: SetupRecipeId;
  phase: SetupPhase;
  /** Install attempts so far, this run. */
  attempts: number;
  /** When the next retry starts (ms epoch), while `retrying`. */
  retryAt?: number;
  /** For `failed`: what went wrong, for people. */
  error?: string;
  /** The install method used ("npm package @openai/codex"). */
  source?: string;
  version?: string | null;
  /** The last lines of install output. */
  log: string[];
  updatedAt: number;
}

export interface SetupState {
  steps: SetupStepState[];
}

export interface SetupProbe {
  installed: boolean;
  version: string | null;
  auth: AuthState;
}

export interface SetupHost {
  /** Whether the machine has a tool an install method needs. */
  has(tool: InstallMethod["needs"]): Promise<boolean>;
  /** Runs an install script in the user's login shell, streaming its output. */
  run(script: string, onLine: (line: string) => void): Promise<{ code: number; output: string }>;
  /** Asks the CLI itself (version, sign-in status). Read-only. */
  probe(id: SetupRecipeId): Promise<SetupProbe>;
  /** Re-reads the login shell's PATH (an installer may have added a folder to it). */
  refreshEnv(): Promise<void>;
  /** Opens the vendor's sign-in where the person can use it (Terminal). */
  openLogin(command: string): Promise<void>;
  save(state: SetupState): void;
  onChange(state: SetupState): void;
  /** A step finished (installed and signed in): the runner should look again. */
  onDone?(id: SetupRecipeId): void;
  sleep?(ms: number): Promise<void>;
  now?(): number;
}

export const RETRY_DELAYS_MS = [5_000, 30_000, 120_000];
/** How often sign-in is checked, and for how long, before the step asks for it again. */
export const SIGN_IN_POLL_MS = 3_000;
export const SIGN_IN_WAIT_MS = 10 * 60_000;
const LOG_LINES = 200;

const FINAL: SetupPhase[] = ["done", "failed", "needs-sign-in"];

export class SetupEngine {
  private state: SetupState;
  private queue: SetupRecipeId[] = [];
  private working: Promise<void> | null = null;
  private cancelled = new Set<SetupRecipeId>();

  constructor(
    private readonly host: SetupHost,
    saved: SetupState | null = null,
  ) {
    this.state = { steps: (saved?.steps ?? []).filter((s) => setupRecipe(s.id)) };
  }

  get snapshot(): SetupState {
    return this.state;
  }

  /**
   * After a restart: steps that were under way start again (each checks first, so finished work is
   * skipped). A sign-in that was open is left for the person to start again, never reopened unasked.
   */
  resume(): void {
    const again: SetupRecipeId[] = [];
    for (const s of this.state.steps) {
      if (s.phase === "signing-in") this.patch(s.id, { phase: "needs-sign-in" });
      else if (!FINAL.includes(s.phase)) again.push(s.id);
    }
    if (again.length) this.enqueue(again, { keep: true });
  }

  /** Queues steps (after any already queued). Steps already queued or under way are left as they are. */
  start(ids: SetupRecipeId[]): void {
    this.enqueue(ids, { keep: false });
  }

  /** Stops a step: its retry is dropped, and it's marked failed once whatever is running ends. */
  cancel(id: SetupRecipeId): void {
    this.queue = this.queue.filter((q) => q !== id);
    const s = this.step(id);
    if (!s || FINAL.includes(s.phase)) return;
    this.cancelled.add(id);
    if (s.phase === "queued") this.fail(id, "Stopped.");
  }

  /** Resolves when nothing is queued or running. */
  async idle(): Promise<void> {
    while (this.working) await this.working;
  }

  private enqueue(ids: SetupRecipeId[], { keep }: { keep: boolean }) {
    for (const id of ids) {
      if (!setupRecipe(id)) continue;
      const s = this.step(id);
      if (!keep && s && !FINAL.includes(s.phase)) continue;
      this.cancelled.delete(id);
      if (!this.queue.includes(id)) this.queue.push(id);
      this.patch(id, { phase: "queued", attempts: keep ? (s?.attempts ?? 0) : 0, error: undefined, retryAt: undefined, ...(keep ? {} : { log: [] }) });
    }
    if (!this.working && this.queue.length) {
      this.working = this.drain().finally(() => {
        this.working = null;
      });
    }
  }

  private async drain() {
    while (this.queue.length) {
      const id = this.queue.shift()!;
      try {
        await this.runStep(setupRecipe(id)!);
      } catch (err) {
        this.fail(id, (err as Error).message || "Setup stopped unexpectedly.");
      }
    }
  }

  private async runStep(r: SetupRecipe) {
    const h = this.host;
    this.patch(r.id, { phase: "checking" });
    let p = await h.probe(r.id);
    if (!p.installed) {
      const installed = await this.install(r);
      if (!installed) return;
      await h.refreshEnv();
      p = await h.probe(r.id);
      if (!p.installed) return this.fail(r.id, `${r.label} installed, but "${r.bin}" isn't on your PATH yet. Open a new Terminal window and run "${r.bin} --version"; if that works, try again.`);
      h.onDone?.(r.id);
    }
    this.patch(r.id, { version: p.version });
    if (this.cancelled.has(r.id)) return this.fail(r.id, "Stopped.");
    if (p.auth === "authenticated" || !r.login) return this.finish(r.id);
    await this.signIn(r);
  }

  /** Installs, retrying network failures. True once the install command succeeded. */
  private async install(r: SetupRecipe): Promise<boolean> {
    const h = this.host;
    const method = await pickInstall(r, (t) => h.has(t));
    if (!method) {
      this.fail(r.id, missingToolsHint(r));
      return false;
    }
    for (let attempt = this.step(r.id)?.attempts ?? 0; ; attempt++) {
      if (this.cancelled.has(r.id)) {
        this.fail(r.id, "Stopped.");
        return false;
      }
      this.patch(r.id, { phase: "installing", attempts: attempt + 1, source: method.source, retryAt: undefined });
      this.log(r.id, `$ ${method.script}`);
      const out = await h.run(method.script, (line) => this.log(r.id, line));
      if (out.code === 0) return true;
      const kind = classifyInstallFailure(out.output);
      const delay = RETRY_DELAYS_MS[attempt];
      if (kind !== "network" || delay === undefined) {
        this.fail(r.id, failureMessage(r, kind, method));
        return false;
      }
      this.patch(r.id, { phase: "retrying", retryAt: this.now() + delay });
      this.log(r.id, `Network error; trying again in ${Math.round(delay / 1000)} s.`);
      await this.sleep(delay);
    }
  }

  /** Opens the vendor's sign-in and waits until the CLI says it's signed in. */
  private async signIn(r: SetupRecipe) {
    const h = this.host;
    this.patch(r.id, { phase: "signing-in" });
    await h.openLogin(r.login!);
    const until = this.now() + SIGN_IN_WAIT_MS;
    while (this.now() < until) {
      await this.sleep(SIGN_IN_POLL_MS);
      if (this.cancelled.has(r.id)) return this.fail(r.id, "Stopped.");
      const p = await h.probe(r.id);
      if (p.auth === "authenticated") {
        h.onDone?.(r.id);
        return this.finish(r.id);
      }
    }
    this.patch(r.id, { phase: "needs-sign-in" });
  }

  private finish(id: SetupRecipeId) {
    this.cancelled.delete(id);
    this.patch(id, { phase: "done", error: undefined, retryAt: undefined });
  }

  private fail(id: SetupRecipeId, error: string) {
    this.cancelled.delete(id);
    this.patch(id, { phase: "failed", error, retryAt: undefined });
  }

  private log(id: SetupRecipeId, line: string) {
    const s = this.step(id);
    if (!s) return;
    // Install output can carry terminal colours and progress redraws.
    const clean = line.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "").trimEnd();
    if (clean) this.patch(id, { log: [...s.log, clean].slice(-LOG_LINES) });
  }

  private step(id: SetupRecipeId): SetupStepState | undefined {
    return this.state.steps.find((s) => s.id === id);
  }

  private patch(id: SetupRecipeId, p: Partial<SetupStepState>) {
    const prev = this.step(id) ?? { id, phase: "queued" as SetupPhase, attempts: 0, log: [], updatedAt: 0 };
    const next = { ...prev, ...p, updatedAt: this.now() };
    for (const k of Object.keys(next) as (keyof SetupStepState)[]) if (next[k] === undefined) delete next[k];
    this.state = { steps: this.step(id) ? this.state.steps.map((s) => (s.id === id ? next : s)) : [...this.state.steps, next] };
    this.host.save(this.state);
    this.host.onChange(this.state);
  }

  private now() {
    return this.host.now?.() ?? Date.now();
  }

  private sleep(ms: number) {
    return this.host.sleep?.(ms) ?? new Promise<void>((r) => setTimeout(r, ms));
  }
}

/** What the confirmation lists for each step: what runs, from where (or that it only signs in). */
export async function confirmLines(ids: SetupRecipeId[], host: Pick<SetupHost, "has" | "probe">): Promise<string[]> {
  const lines: string[] = [];
  for (const id of ids) {
    const r = setupRecipe(id);
    if (!r) continue;
    const p = await host.probe(id).catch(() => null);
    if (p?.installed) {
      lines.push(p.auth === "authenticated" || !r.login ? `${r.label}: already set up.` : `${r.label}: already installed. Opens its sign-in (${r.login}) in Terminal, for your ${r.account} account.`);
      continue;
    }
    const m = await pickInstall(r, (t) => host.has(t));
    lines.push(m ? `${r.label}: installs from ${m.source}:\n    ${m.script}${r.login ? `\n  then opens its sign-in in Terminal, for your ${r.account} account.` : ""}` : `${r.label}: can't install here (${r.install.map((x) => x.needs).join(" or ")} needed).`);
  }
  return lines;
}
