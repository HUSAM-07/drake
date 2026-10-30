// Login-shell environment hydration. An app opened from Finder or the Dock gets launchd's minimal
// PATH (/usr/bin:/bin:/usr/sbin:/sbin), so `claude` from npm, Homebrew, mise or nvm isn't found.
// Before the runner starts we ask the user's login shell for the variables that matter, between
// markers so whatever the rc files print (banners, `nvm use` chatter) can't be mistaken for a value.
// After T3 Code's apps/desktop DesktopShellEnvironment.ts.

/** What we read from the login shell. */
export const SHELL_ENV_NAMES = [
  "PATH",
  "SSH_AUTH_SOCK",
  "HOMEBREW_PREFIX",
  "HOMEBREW_CELLAR",
  "HOMEBREW_REPOSITORY",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "LC_MESSAGES",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
] as const;

const SHELL_TIMEOUT_MS = 5000;
const LAUNCHCTL_TIMEOUT_MS = 2000;

const start = (name: string) => `__SW_ENV_${name}_START__`;
const end = (name: string) => `__SW_ENV_${name}_END__`;

/** The script the login shell runs: each variable between its own start and end markers. */
export function shellEnvScript(names: readonly string[] = SHELL_ENV_NAMES): string {
  return names.map((n) => `printf '%s\\n' '${start(n)}'; printenv ${n}; printf '%s\\n' '${end(n)}'`).join("; ");
}

/** Values between the markers; a variable that's unset or empty is left out. */
export function parseShellEnv(output: string, names: readonly string[] = SHELL_ENV_NAMES): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of names) {
    const s = output.indexOf(`${start(n)}\n`);
    if (s === -1) continue;
    const from = s + start(n).length + 1;
    const e = output.indexOf(end(n), from);
    if (e === -1) continue;
    const value = output.slice(from, e).replace(/\r?\n$/, "");
    if (value) out[n] = value;
  }
  return out;
}

/** `first` then `second`, each entry once, empty entries dropped. */
export function mergePath(first: string | undefined, second: string | undefined): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of `${first ?? ""}:${second ?? ""}`.split(":")) {
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out.join(":");
}

/** Runs a command and resolves to its stdout, or null on failure or timeout. */
export type Exec = (file: string, args: string[], timeoutMs: number) => Promise<string | null>;

export interface HydrateOptions {
  env: NodeJS.ProcessEnv;
  exec: Exec;
  /** The user's login shell; falls back to /bin/zsh (the macOS default) when unset or not absolute. */
  shell?: string;
}

/**
 * The environment the runner gets: this process's, with the login shell's PATH first and its other
 * variables filled in. If the shell fails or times out, `launchctl getenv PATH` is the fallback.
 */
export async function hydrateEnv({ env, exec, shell }: HydrateOptions): Promise<{ env: NodeJS.ProcessEnv; source: "login-shell" | "launchctl" | "inherited" }> {
  const sh = shell && shell.startsWith("/") ? shell : "/bin/zsh";
  const raw = await exec(sh, ["-ilc", shellEnvScript()], SHELL_TIMEOUT_MS);
  const found = raw ? parseShellEnv(raw) : {};
  let source: "login-shell" | "launchctl" | "inherited" = found.PATH ? "login-shell" : "inherited";
  if (!found.PATH) {
    const p = (await exec("/bin/launchctl", ["getenv", "PATH"], LAUNCHCTL_TIMEOUT_MS))?.trim();
    if (p) {
      found.PATH = p;
      source = "launchctl";
    }
  }
  const next: NodeJS.ProcessEnv = { ...env };
  for (const [k, v] of Object.entries(found)) if (k !== "PATH" && !next[k]) next[k] = v;
  next.PATH = mergePath(found.PATH, env.PATH);
  // CLIs print garbage (or refuse to start) without a UTF-8 locale; Finder-launched apps often have none.
  if (!next.LANG && !next.LC_ALL && !next.LC_CTYPE) next.LC_CTYPE = "en_US.UTF-8";
  return { env: next, source };
}
