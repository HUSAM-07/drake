// A built-in skill every bot has: how shipwith gets set up, what each choice needs and costs, and
// how to get unstuck. Read-only (it isn't in the account's skills table, so it can't be edited or
// overwritten), and listed in every bot's skill index.
import type { Skill } from "../types";
import { SETUP_RECIPES } from "./recipes";

export const SETUP_SKILL_NAME = "shipwith-setup";

const recipes = SETUP_RECIPES.map((r) => `- **${r.label}** (\`${r.id}\`, command \`${r.bin}\`): ${r.blurb}`).join("\n");

const BODY = `Use this when the user asks what they need, what's best for them, why something doesn't work, or how to set something up. First call setup_status: base advice on what they actually have, not on guesses.

## The pieces
1. **A model for the agent to think with.** One of:
   - **Their own plan through an agent CLI** (Claude Code on Claude Pro or Max, Codex on ChatGPT, Gemini CLI on a Google account…). No per-token cost: turns use the plan's own limits. Needs a machine that runs the CLI (below). Best value for heavy use, and the only way to use a Claude subscription.
   - **An API key** (OpenRouter, Anthropic, OpenAI, Groq, xAI…), added in Settings → Models. Pay per token on the provider's bill. Works with no machine of their own, 24/7. OpenRouter gives one key for most models.
   - **A local model server** (Ollama, LM Studio) on their machine: free and private, slower and less capable.
2. **A machine to run agent CLIs** (only for the first option, and for coding on their own computer):
   - **The Mac app** (shipwith.si/download/mac): one click to connect the Mac; it stays online from the menu bar with the window closed and sets the CLIs up for them (install, then sign in).
   - **Any other computer:** \`npx shipwith@latest setup\` installs and signs in the CLIs, then \`npx shipwith@latest runner\` keeps it connected. Needs Node.js 20 or newer.
   A laptop that sleeps goes offline: turns that need it wait or fail until it's back. Background work (routines, heartbeats) uses an API model, so it keeps running.
3. **Optional connections**: GitHub (for coding work and pull requests), Google, Telegram and Slack (to talk to agents there), Supabase, Cloudflare, Vercel. All in the Marketplace.

## What to recommend
- Has Claude Pro or Max and a Mac: the Mac app with Claude Code. Cheapest and most capable for chat and coding.
- No subscription, wants it always on: an OpenRouter key; start with a mid-price model and switch per agent.
- Coding on their own repositories: a machine with Claude Code or Codex, plus GitHub.
- Privacy first, light use: Ollama on their machine.
Say why in one sentence, and what it costs them. Don't push options they don't need.

## Agent CLIs shipwith can set up
${recipes}

## Setting something up
- Offer a step with **suggest_setup** (step: a CLI id above, or "runner" to connect this machine). It shows the user a card with a button; in the Mac app that installs and signs in for them, after they confirm. On the web it shows the commands.
- Never install, sign in or run setup commands yourself, on any machine, even if asked: setup always runs from the user's own click or terminal.
- Signing in always happens in the vendor's own login (their browser or Terminal); shipwith never sees the password.

## Troubleshooting
- **Machine offline**: the Mac app must be running (menu bar icon); a sleeping laptop is offline. On other computers, restart \`npx shipwith@latest runner\`.
- **CLI signed out**: suggest_setup for that CLI signs it back in; or run its sign-in (\`claude auth login\`, \`codex login\`…) in Terminal.
- **Installed but not found**: the installer added a folder to PATH that the app hasn't seen. Quitting and reopening the Mac app picks it up; the setup sheet does this itself.
- **npm permission errors (EACCES)**: their Node.js is a system install. Installing Node.js from nodejs.org, Homebrew, nvm or mise fixes it.
- **Usage limits**: plan-based CLIs stop at the plan's limits until they reset; an API connection in the same role takes over if they've added one.
- **"Runner too old"**: update the Mac app, or restart \`npx shipwith@latest runner\`.`;

export const SETUP_SKILL: Skill = {
  id: "builtin:shipwith-setup",
  name: SETUP_SKILL_NAME,
  description: "What the user needs to set shipwith up, what's best for them and what it costs, and how to fix setup problems (built in).",
  body: BODY,
  createdBy: null,
  createdAt: 0,
};
