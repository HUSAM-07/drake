// "Set up this Mac": the setup engine (packages/core setup/engine.ts) on this machine. Installs run
// in the user's login shell with the PATH the runner gets, sign-ins open in Terminal, and the state
// lives in userData so a restart resumes it. Nothing here takes a command from the page: it gets
// recipe ids, and every install is confirmed in a native dialog first (main.ts).
import { spawn, execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { defaultDrivers, setupRecipe, agentProbe, type ExecResult, type InstallMethod, type ProcessHost, type SetupHost, type SetupProbe, type SetupRecipeId, type SetupState } from "@shipwith/core";

/** An install that hasn't finished in this long is stuck (a prompt nobody can answer). */
export const INSTALL_TIMEOUT_MS = 15 * 60_000;
const PROBE_TIMEOUT_MS = 20_000;

export function loadSetupState(file: string): SetupState | null {
  try {
    const s = JSON.parse(readFileSync(file, "utf8")) as SetupState;
    return Array.isArray(s?.steps) ? s : null;
  } catch {
    return null;
  }
}

/** Saves at most every 250 ms (install logs change the state line by line). */
export function debouncedSave(file: string, ms = 250): (s: SetupState) => void {
  let pending: SetupState | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (s) => {
    pending = s;
    timer ??= setTimeout(() => {
      timer = null;
      try {
        writeFileSync(file, JSON.stringify(pending));
      } catch {
        // best effort: the next change saves again
      }
    }, ms);
  };
}

/** A shell command with this env, buffered (for probes, which are read-only). */
function execIn(env: () => NodeJS.ProcessEnv) {
  return (command: string, opts: { timeoutMs?: number } = {}): Promise<ExecResult> =>
    new Promise((resolve) => {
      execFile("/bin/bash", ["-c", command], { env: env(), timeout: opts.timeoutMs ?? PROBE_TIMEOUT_MS, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) =>
        resolve({ stdout: String(stdout), stderr: String(stderr), exitCode: err ? (typeof (err as { code?: unknown }).code === "number" ? (err as { code: number }).code : 1) : 0 }),
      );
    });
}

export interface MacSetupOptions {
  /** The runner's environment, as it is now (it changes when PATH is re-read). */
  env: () => NodeJS.ProcessEnv;
  /** The user's login shell. */
  shell: string;
  refreshEnv: () => Promise<void>;
  openTerminal: (command: string) => Promise<void>;
  save: (s: SetupState) => void;
  onChange: (s: SetupState) => void;
  onDone: (id: SetupRecipeId) => void;
}

export function macSetupHost(o: MacSetupOptions): SetupHost {
  const exec = execIn(o.env);
  const drivers = defaultDrivers();
  const host: ProcessHost = {
    kind: "node",
    spawn: () => Promise.reject(new Error("probes don't start sessions")),
    exec,
    readFileBase64: () => Promise.reject(new Error("not available")),
  };
  return {
    // Fixed tool names, never input.
    has: async (tool: InstallMethod["needs"]) => (await exec(`command -v ${tool}`)).exitCode === 0,
    run(script, onLine) {
      return new Promise((resolve) => {
        // A login shell, so nvm, mise and Homebrew set up npm the way the user's Terminal does.
        const child = spawn(o.shell, ["-ilc", script], { env: { ...o.env(), CI: "1", npm_config_yes: "true" }, stdio: ["ignore", "pipe", "pipe"] });
        let output = "";
        let rest = "";
        const take = (d: Buffer) => {
          const text = d.toString("utf8");
          output = (output + text).slice(-20_000);
          const lines = (rest + text).split(/\r?\n|\r/);
          rest = lines.pop() ?? "";
          for (const l of lines) onLine(l);
        };
        child.stdout.on("data", take);
        child.stderr.on("data", take);
        const timer = setTimeout(() => child.kill("SIGKILL"), INSTALL_TIMEOUT_MS);
        child.on("error", (err) => {
          clearTimeout(timer);
          resolve({ code: 127, output: `${output}\n${err.message}` });
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          if (rest) onLine(rest);
          resolve({ code: code ?? 1, output });
        });
      });
    },
    async probe(id): Promise<SetupProbe> {
      if (!drivers.has(id)) return { installed: false, version: null, auth: "unknown" };
      const p = agentProbe(id, await drivers.get(id).probe(host));
      return { installed: p.installed, version: p.version, auth: p.auth };
    },
    refreshEnv: o.refreshEnv,
    openLogin: o.openTerminal,
    save: o.save,
    onChange: o.onChange,
    onDone: o.onDone,
  };
}

/** The menu bar's setup line while something is being set up ("Setting up Codex…"), else null. */
export function setupLabel(s: SetupState): string | null {
  const busy = s.steps.find((x) => x.phase === "installing" || x.phase === "checking" || x.phase === "retrying" || x.phase === "queued");
  if (busy) return `${busy.phase === "retrying" ? "Retrying" : "Setting up"} ${setupRecipe(busy.id)?.label ?? busy.id}…`;
  const signIn = s.steps.find((x) => x.phase === "signing-in");
  return signIn ? `Waiting for ${setupRecipe(signIn.id)?.label ?? signIn.id} sign-in…` : null;
}
