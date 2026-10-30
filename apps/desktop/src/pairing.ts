// This Mac's runner credential and the app's small preferences, in userData. The secret is
// encrypted with safeStorage (a key in the login Keychain), so the file alone is useless; without
// Keychain access we keep nothing on disk and the web app pairs again next launch.
import { app, safeStorage } from "electron";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface StoredRunner {
  apiUrl: string;
  runnerId: string;
  secret: string;
}

const runnerPath = () => join(app.getPath("userData"), "runner.json");
const prefsPath = () => join(app.getPath("userData"), "prefs.json");

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}

/** The saved credential for `apiUrl`, or null (none, another server, or Keychain refused). */
export function loadRunner(apiUrl: string): StoredRunner | null {
  const r = readJson<{ apiUrl: string; runnerId: string; secret: string }>(runnerPath());
  if (!r || r.apiUrl !== apiUrl || !r.runnerId || !r.secret || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return { apiUrl, runnerId: r.runnerId, secret: safeStorage.decryptString(Buffer.from(r.secret, "base64")) };
  } catch {
    return null;
  }
}

export function saveRunner(r: StoredRunner): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("The Keychain isn't available, so this Mac can't keep its runner credential.");
  const secret = safeStorage.encryptString(r.secret).toString("base64");
  writeFileSync(runnerPath(), JSON.stringify({ apiUrl: r.apiUrl, runnerId: r.runnerId, secret }, null, 2), { mode: 0o600 });
}

export function forgetRunner(): void {
  rmSync(runnerPath(), { force: true });
}

export interface Prefs {
  /** The runner was paused from the menu bar; stays paused across launches. */
  paused?: boolean;
  /** quitAndInstall was called for this version; if we start on another one, the install failed. */
  installing?: string;
  /** A version whose install failed: don't offer it automatically again. */
  failedUpdate?: string;
}

export function loadPrefs(): Prefs {
  return readJson<Prefs>(prefsPath()) ?? {};
}

export function savePrefs(patch: Partial<Prefs>): Prefs {
  const next = { ...loadPrefs(), ...patch };
  writeFileSync(prefsPath(), JSON.stringify(next, null, 2));
  return next;
}
