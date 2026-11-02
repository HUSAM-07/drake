// `shipwith setup [cli…]`: the Mac app's "Set up this Mac", in a terminal, on any machine. The same
// recipes and engine (packages/core setup/): check first, install with the vendor's own method,
// retry network failures, re-read PATH, then run the vendor's sign-in right here and wait for it.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { agentProbe, confirmLines, defaultDrivers, isSetupRecipeId, SETUP_RECIPES, SetupEngine, setupRecipe, type SetupHost, type SetupRecipeId, type SetupState } from "@shipwith/core";
import { configPath } from "./client";
import { nodeHost } from "./runner";

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[22m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[22m`,
  green: (s: string) => `\x1b[32m${s}\x1b[39m`,
  red: (s: string) => `\x1b[31m${s}\x1b[39m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[39m`,
};

export class SetupError extends Error {}

const shell = () => (process.env.SHELL?.startsWith("/") ? process.env.SHELL : "/bin/bash");

/** Runs a script in the login shell. Streams to `onLine`, or straight to this terminal when interactive. */
function runInShell(script: string, opts: { onLine?: (l: string) => void; interactive?: boolean }): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(shell(), ["-ilc", script], { env: process.env, stdio: opts.interactive ? "inherit" : ["ignore", "pipe", "pipe"] });
    let output = "";
    let rest = "";
    const take = (d: Buffer) => {
      const text = d.toString("utf8");
      output = (output + text).slice(-20_000);
      const lines = (rest + text).split(/\r?\n|\r/);
      rest = lines.pop() ?? "";
      for (const l of lines) opts.onLine?.(l);
    };
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    child.on("error", (err) => resolve({ code: 127, output: err.message }));
    child.on("close", (code) => {
      if (rest) opts.onLine?.(rest);
      resolve({ code: code ?? 1, output });
    });
  });
}

/** The login shell's PATH now (an installer may have added a folder to it). */
async function refreshPath(): Promise<void> {
  const r = await runInShell(`printf '%s' "__SW_PATH__$PATH"`, {});
  const path = r.output.split("__SW_PATH__").pop();
  if (r.code === 0 && path) process.env.PATH = [...new Set([...path.split(":"), ...(process.env.PATH ?? "").split(":")])].filter(Boolean).join(":");
}

function cliHost(stateFile: string): SetupHost {
  const drivers = defaultDrivers();
  const said = new Map<string, string>();
  return {
    has: async (tool) => (await nodeHost().exec(`command -v ${tool}`, { timeoutMs: 10_000 })).exitCode === 0,
    run: (script, onLine) =>
      runInShell(script, {
        onLine(l) {
          onLine(l);
          console.log(c.dim(`  │ ${l}`));
        },
      }),
    async probe(id) {
      const p = agentProbe(id, await drivers.get(id).probe(nodeHost()));
      return { installed: p.installed, version: p.version, auth: p.auth };
    },
    refreshEnv: refreshPath,
    async openLogin(command) {
      console.log(`\n  ${c.bold(`Signing in: ${command}`)} ${c.dim("(follow its steps; setup carries on when you're signed in)")}\n`);
      await runInShell(command, { interactive: true });
    },
    save(s: SetupState) {
      try {
        writeFileSync(stateFile, JSON.stringify(s));
      } catch {
        // best effort
      }
    },
    onChange(s) {
      for (const st of s.steps) {
        if (said.get(st.id) === st.phase) continue;
        said.set(st.id, st.phase);
        const label = setupRecipe(st.id)!.label;
        if (st.phase === "installing" && st.attempts === 1) console.log(`${c.bold(label)}: installing from ${st.source}…`);
        else if (st.phase === "retrying") console.log(c.yellow(`${label}: network error, trying again in ${Math.round(((st.retryAt ?? Date.now()) - Date.now()) / 1000)} s…`));
        else if (st.phase === "done") console.log(`${c.green("✓")} ${label} is ready${st.version ? ` (${st.version})` : ""}.`);
        else if (st.phase === "failed") console.log(`${c.red("✗")} ${label}: ${st.error}`);
        else if (st.phase === "needs-sign-in") console.log(`${c.yellow("!")} ${label} isn't signed in yet. Run ${c.bold(`shipwith setup ${st.id}`)} again when you're ready.`);
      }
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}

const ask = async (q: string): Promise<boolean> => {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const a = (await rl.question(q)).trim().toLowerCase();
    return a === "" || a === "y" || a === "yes";
  } finally {
    rl.close();
  }
};

export async function runSetup(ids: string[], o: { yes?: boolean } = {}): Promise<void> {
  const bad = ids.filter((id) => !isSetupRecipeId(id));
  if (bad.length) throw new SetupError(`Unknown: ${bad.join(", ")}. Choose from: ${SETUP_RECIPES.map((r) => r.id).join(", ")}.`);
  const host = cliHost(join(dirname(configPath), "setup.json"));
  const chosen = [...ids] as SetupRecipeId[];
  if (!chosen.length) {
    // No list: show where each CLI stands, and offer the ones that aren't ready.
    console.log(c.bold("Agent CLIs on this machine"));
    const todo: SetupRecipeId[] = [];
    for (const r of SETUP_RECIPES) {
      const p = await host.probe(r.id).catch(() => null);
      const ready = p?.installed && (p.auth === "authenticated" || !r.login);
      console.log(`  ${ready ? c.green("✓") : c.dim("○")} ${r.label.padEnd(12)} ${c.dim(ready ? `ready${p?.version ? ` · ${p.version}` : ""}` : p?.installed ? "signed out" : "not installed")}`);
      if (!ready) todo.push(r.id);
    }
    if (!todo.length) return console.log(`\n${c.green("✓")} Everything's set up. Connect this machine with ${c.bold("npx shipwith@latest runner")}.`);
    if (!process.stdin.isTTY) throw new SetupError(`Name what to set up, for example: shipwith setup ${todo[0]} --yes`);
    console.log("");
    for (const id of todo) if (await ask(`Set up ${setupRecipe(id)!.label}? ${c.dim("[Y/n]")} `)) chosen.push(id);
    if (!chosen.length) return;
  }
  if (!o.yes) {
    if (!process.stdin.isTTY) throw new SetupError("Add --yes to set up without asking.");
    console.log(`\n${(await confirmLines(chosen, host)).map((l) => `  ${l}`).join("\n")}\n`);
    if (!(await ask(`Go ahead? ${c.dim("[Y/n]")} `))) return;
  }
  const engine = new SetupEngine(host, loadState(join(dirname(configPath), "setup.json")));
  engine.start(chosen);
  await engine.idle();
  const failed = engine.snapshot.steps.filter((s) => chosen.includes(s.id) && s.phase !== "done");
  if (failed.length) process.exitCode = 1;
  else console.log(`\nNext: ${c.bold("npx shipwith@latest runner")} connects this machine, so your agents can use ${chosen.map((id) => setupRecipe(id)!.label).join(", ")}.`);
}

function loadState(file: string): SetupState | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as SetupState;
  } catch {
    return null;
  }
}
