// Setup recipes: how each agent CLI gets onto a machine and signed in. Fixed code, shared by the Mac
// app and `shipwith setup`; the page and the server only ever name a recipe by id, never send a
// command. Each recipe lists the vendor's own install methods in order of preference, and the first
// one this machine has the tools for is used.
import { DRIVER_LABELS } from "../adapters/agent";

export type SetupRecipeId = "claude-code" | "codex" | "acp:gemini" | "opencode" | "cursor" | "acp:qwen" | "acp:goose";

export interface InstallMethod {
  /** The tool it runs with; the method is skipped when this machine doesn't have it. */
  needs: "npm" | "curl" | "brew";
  /** The whole install, run in the user's login shell. */
  script: string;
  /** Where it comes from, for the confirmation ("npm package @openai/codex"). */
  source: string;
}

export interface SetupRecipe {
  id: SetupRecipeId;
  label: string;
  /** The command it puts on PATH. */
  bin: string;
  /** Whose account it signs in with, for copy. */
  account: string;
  /** What it's for, one line (the setup sheet and the setup skill). */
  blurb: string;
  install: InstallMethod[];
  /** The vendor's own sign-in, opened in Terminal; null when the CLI asks on first run. */
  login: string | null;
}

const npm = (pkg: string): InstallMethod => ({ needs: "npm", script: `npm install -g ${pkg}`, source: `npm package ${pkg.replace(/@latest$/, "")}` });

export const SETUP_RECIPES: SetupRecipe[] = [
  {
    id: "claude-code",
    label: DRIVER_LABELS["claude-code"],
    bin: "claude",
    account: "Claude",
    blurb: "Anthropic's coding agent. Signs in with your Claude Pro or Max plan, so your agents chat and code on it at no extra cost.",
    install: [{ needs: "curl", script: "curl -fsSL https://claude.ai/install.sh | bash", source: "Anthropic's installer (claude.ai/install.sh)" }, npm("@anthropic-ai/claude-code")],
    login: "claude auth login",
  },
  {
    id: "codex",
    label: DRIVER_LABELS.codex,
    bin: "codex",
    account: "ChatGPT",
    blurb: "OpenAI's coding agent. Signs in with your ChatGPT plan.",
    install: [npm("@openai/codex"), { needs: "brew", script: "brew install --cask codex", source: "Homebrew cask codex" }],
    login: "codex login",
  },
  {
    id: "acp:gemini",
    label: DRIVER_LABELS["acp:gemini"],
    bin: "gemini",
    account: "Google",
    blurb: "Google's coding agent. Signs in with your Google account on its first run.",
    install: [npm("@google/gemini-cli"), { needs: "brew", script: "brew install gemini-cli", source: "Homebrew formula gemini-cli" }],
    login: "gemini",
  },
  {
    id: "opencode",
    label: DRIVER_LABELS.opencode,
    bin: "opencode",
    account: "OpenCode",
    blurb: "An open-source coding agent that works with many model providers.",
    install: [{ needs: "curl", script: "curl -fsSL https://opencode.ai/install | bash", source: "OpenCode's installer (opencode.ai/install)" }, npm("opencode-ai")],
    login: "opencode auth login",
  },
  {
    id: "cursor",
    label: DRIVER_LABELS.cursor,
    bin: "cursor-agent",
    account: "Cursor",
    blurb: "Cursor's coding agent in the terminal. Signs in with your Cursor plan.",
    install: [{ needs: "curl", script: "curl -fsS https://cursor.com/install | bash", source: "Cursor's installer (cursor.com/install)" }],
    login: "cursor-agent login",
  },
  {
    id: "acp:qwen",
    label: DRIVER_LABELS["acp:qwen"],
    bin: "qwen",
    account: "Qwen",
    blurb: "Alibaba's open-source coding agent. Signs in on its first run.",
    install: [npm("@qwen-code/qwen-code@latest")],
    login: "qwen",
  },
  {
    id: "acp:goose",
    label: DRIVER_LABELS["acp:goose"],
    bin: "goose",
    account: "Goose",
    blurb: "Block's open-source agent. Set up its model provider with goose configure.",
    install: [
      { needs: "curl", script: "curl -fsSL https://github.com/block/goose/releases/download/stable/download_cli.sh | CONFIGURE=false bash", source: "Block's installer (github.com/block/goose)" },
      { needs: "brew", script: "brew install block-goose-cli", source: "Homebrew formula block-goose-cli" },
    ],
    login: "goose configure",
  },
];

const BY_ID = new Map(SETUP_RECIPES.map((r) => [r.id, r]));

export const isSetupRecipeId = (id: unknown): id is SetupRecipeId => typeof id === "string" && BY_ID.has(id as SetupRecipeId);

export function setupRecipe(id: string): SetupRecipe | null {
  return BY_ID.get(id as SetupRecipeId) ?? null;
}

/** The first install method this machine can run (`has` says which tools it has), or null. */
export async function pickInstall(recipe: SetupRecipe, has: (tool: InstallMethod["needs"]) => Promise<boolean>): Promise<InstallMethod | null> {
  for (const m of recipe.install) if (await has(m.needs)) return m;
  return null;
}

/** What to tell someone whose machine has none of a recipe's tools. */
export function missingToolsHint(recipe: SetupRecipe): string {
  const needs = [...new Set(recipe.install.map((m) => m.needs))];
  if (needs.includes("npm")) return `${recipe.label} installs with npm, which comes with Node.js. Install Node.js 20 or newer from nodejs.org, then try again.`;
  return `${recipe.label} needs ${needs.join(" or ")} to install, and this machine has neither.`;
}

export type InstallFailure = "network" | "permission" | "other";

/** Why an install failed, from its output: network failures are worth retrying, the rest need the user. */
export function classifyInstallFailure(output: string): InstallFailure {
  if (/EACCES|EPERM|permission denied|Operation not permitted|must be run as root/i.test(output)) return "permission";
  if (/ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|socket hang up|network|Could not resolve host|Failed to connect|curl: \((6|7|28|35|52|56)\)|\b5\d\d\b.*(Service|Gateway|Server)|timed? ?out/i.test(output)) return "network";
  return "other";
}

/** A failure's message for people, with the fix where there's a usual one. */
export function failureMessage(recipe: SetupRecipe, kind: InstallFailure, method: InstallMethod | null): string {
  if (kind === "permission" && method?.needs === "npm")
    return `npm can't write to its global folder. Use a Node.js from nodejs.org, Homebrew, nvm or mise (they install into your home folder), or run "${method.script}" yourself in Terminal.`;
  if (kind === "permission") return `The installer wasn't allowed to write where it needed to. Run "${method?.script ?? recipe.label}" yourself in Terminal to see why.`;
  if (kind === "network") return "The download kept failing. Check this Mac's internet connection, then try again.";
  return `${recipe.label} didn't install. The log below says why.`;
}
