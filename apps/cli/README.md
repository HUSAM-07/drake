# shipwith

shipwith in your terminal. Talk to your always-on bots, approve what they want to do, and manage their routines from an interactive TUI or from scripts.

shipwith runs at [app.shipwith.si](https://app.shipwith.si). Every bot has its own computer, memory and schedule, and messages you only when it matters.

## Install

```bash
npm i -g shipwith
```

You need Node.js 22 or later. This package used to be called `drake-cli`; if you were logged in with it, your login carries over.

## Get started

```bash
shipwith login        # approve the sign-in in your browser
shipwith key connect  # connect your OpenRouter key (bots run on your own key)
shipwith              # open the interactive UI
```

shipwith is bring-your-own-key. Your bots' model calls run on your OpenRouter account, so you pay providers directly. To paste a key instead of using the browser flow, pipe it in so it never lands in your shell history:

```bash
pbpaste | shipwith key set
```

## Commands

| Command | What it does |
| --- | --- |
| `shipwith` / `shipwith chat [bot]` | Interactive TUI: bots, chat, approvals |
| `shipwith login [--server URL]` | Sign in. The default server is `https://app.shipwith.si` |
| `shipwith key [status\|set\|connect\|rm]` | Manage your OpenRouter key |
| `shipwith send <bot> <message…>` | Send a message and wait for the reply (add `--no-wait` to return right away) |
| `shipwith bots` / `shipwith bots create <name>` | List or create bots |
| `shipwith logs <bot>` | Recent conversation |
| `shipwith approvals` / `shipwith approve <id>` / `shipwith reject <id>` | Handle pending approvals |
| `shipwith routines <bot>` | List, add or remove cron routines |
| `shipwith whoami` / `shipwith status` | Account and server status |
| `shipwith runner [--name N] [--concurrency 1-4] [--pass-env A,B] [--reset]` | Run coding agents (your own Claude Code or Codex) on this machine |

## Coding agents on your machine

```bash
npx shipwith@latest login
npx shipwith@latest runner
```

The runner picks up the coding work you start from a project's Ship tab (spec → pull request → deploy) and runs it with the `claude` or `codex` you're already signed in to here, on your own plan. Leave it running; it reconnects by itself.

**What the runner can and can't do**

- It registers once with your sign-in and then uses its own credential (`~/.config/shipwith/runner.json`, readable only by you). That credential can only connect this runner and upload builds for jobs sent to it; it can't read your bots, messages or settings. Remove the runner in Settings → Developer and the credential stops working at once.
- Each job gets a GitHub token for that one repository (about an hour). git reads it through a credential helper, so it never appears in a URL, the repo's config or the process list.
- One job runs at a time by default (`--concurrency` raises it to 4), and never two in the same worktree.
- Agents see an allowlisted environment: system basics, their own sign-in variables (`ANTHROPIC_*`, `OPENAI_*`…) and common toolchains, never shipwith's credentials. Add a variable with `--pass-env NAME`.
- **The agent runs as you.** Claude Code's file tools are kept out of `~/.config/shipwith`, but an agent with a shell can do anything your user can. For repositories you don't fully trust, run the runner on a separate machine, in a container or as a separate user.

Environment: `SHIPWITH_URL` (server), `SHIPWITH_TOKEN` (API token), `SHIPWITH_CONFIG` (config path; default `~/.config/shipwith/config.json`). The old `DRAKE_*` names still work.
