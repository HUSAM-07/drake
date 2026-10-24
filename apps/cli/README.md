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

Environment: `SHIPWITH_URL` (server), `SHIPWITH_TOKEN` (API token), `SHIPWITH_CONFIG` (config path; default `~/.config/shipwith/config.json`). The old `DRAKE_*` names still work.
