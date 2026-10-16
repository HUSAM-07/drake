# drake-cli

Drake in your terminal. Talk to your always-on bots, approve what they want to do, and manage their routines from an interactive TUI or from scripts.

Drake runs at [drake.ihusam.tech](https://drake.ihusam.tech). Every bot has its own computer, memory and schedule, and messages you only when it matters.

## Install

```bash
npm i -g drake-cli
```

You need Node.js 22 or later.

## Get started

```bash
drake login        # approve the sign-in in your browser
drake key connect  # connect your OpenRouter key (bots run on your own key)
drake              # open the interactive UI
```

Drake is bring-your-own-key. Your bots' model calls run on your OpenRouter account, so you pay providers directly. To paste a key instead of using the browser flow, pipe it in so it never lands in your shell history:

```bash
pbpaste | drake key set
```

## Commands

| Command | What it does |
| --- | --- |
| `drake` / `drake chat [bot]` | Interactive TUI: bots, chat, approvals |
| `drake login [--server URL]` | Sign in. The default server is `https://drake.ihusam.tech` |
| `drake key [status\|set\|connect\|rm]` | Manage your OpenRouter key |
| `drake send <bot> <message…>` | Send a message and wait for the reply (add `--no-wait` to return right away) |
| `drake bots` / `drake bots create <name>` | List or create bots |
| `drake logs <bot>` | Recent conversation |
| `drake approvals` / `drake approve <id>` / `drake reject <id>` | Handle pending approvals |
| `drake routines <bot>` | List, add or remove cron routines |
| `drake whoami` / `drake status` | Account and server status |

Environment: `DRAKE_URL` (server), `DRAKE_TOKEN` (API token), `DRAKE_CONFIG` (config path; default `~/.config/drake/config.json`).
