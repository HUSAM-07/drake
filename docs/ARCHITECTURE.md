# Reference architecture: "How always-on agents work"

Source talk: **Lee Robinson, Stanford CS146S — "How always-on agents work"**
(<https://youtu.be/L1OBRtfPS34>), about the architecture of **Grok Bot**, an always-on,
proactive agent product.

> **How this was extracted.** The build environment's network policy blocks YouTube
> and the slide write-ups (only package registries and GitHub are reachable), so the
> video frames and slides could **not** be watched or screenshotted directly. The
> architecture below was put together from the talk's published chapter list, the
> speaker's own posts about Grok Bot's technical decisions, the public Grok Bot docs,
> and several independent write-ups of the lecture (listed at the end). Every item is
> tagged with its confidence:
>
> - **[talk]**: attributed to the lecture by two or more independent summaries
> - **[speaker]**: stated by the speaker in his own posts about the product
> - **[docs]**: from the product's public documentation
> - **[inferred]**: not stated, but needed for the system to work. shipwith's own call.
>
> Once the network allows it, re-check this file against the video's frames (see
> `scripts/extract-video.sh`).

## Talk outline (chapters)

| Time  | Chapter                       |
| ----- | ----------------------------- |
| 2:35  | How we got here               |
| 6:13  | What changed in the models    |
| 10:06 | Inside an always-on agent     |
| 18:07 | The harness                   |
| 27:26 | Context engineering           |
| 34:26 | Where this is going           |

## 1. How we got here / what changed in the models

- AI products moved in stages: autocomplete → chat → agents in your editor or terminal
  → **always-on agents that have their own computer and memory** **[talk]**.
- Models became reliable at long, tool-heavy tasks: many tool calls in a row, recovering
  from errors, and computer and browser use. That makes delegating whole jobs workable
  **[talk]**.
- The always-on model only pays off if **an idle agent costs almost nothing and an active
  agent is cheap** **[talk]**.

## 2. Inside an always-on agent

```
            ┌──────────── surfaces (thin clients) ────────────┐
            │  web app · desktop · mobile · Slack · (CLI)     │
            └───────────────┬─────────────────────────────────┘
                            │  one tool: "send message"            [speaker]
                            ▼
 wake triggers ──► ROUTER (dedupe · prioritise · coalesce) ──► DURABLE RUN
 user msg, routine,                                             (Temporal workflow)  [talk]
 webhook/event,                                                 │
 bot→bot msg,                                                   ▼
 approval result                                         HARNESS (thick server)
                                                         model ⇄ tools loop
                                                         sub-agents, tool search   [talk]
                                                                │
                                   ┌────────────────────────────┼──────────────────┐
                                   ▼                            ▼                  ▼
                           ALWAYS-ON COMPUTER            AUTO REVIEW          MEMORY (layered)
                           persistent VM per account     independent model    + compaction
                           files · terminal · browser    allow / ask / deny   + prompt cache
                           sleeps when idle, wakes on    approvals expire     [talk]
                           demand  [talk][docs]          ~10 min unattended [docs]
```

1. **Wake triggers** **[talk]**: things that wake an agent. User messages from any
   surface, scheduled **routines** (cron) **[docs]**, external events and webhooks
   **[docs]**, messages from another bot **[docs]**, and resolved approvals.
2. **Router** **[talk]**: drops duplicate wakes, ranks them (a human waiting beats a
   background routine), and merges a burst of events into one turn. That way the bot
   runs one conversation turn at a time, and a single queue per bot doesn't become a
   bottleneck.
3. **Durable runs** **[talk]**: each turn runs as a **Temporal** durable workflow, so it
   survives crashes and deploys, can wait hours for an approval, and picks up exactly
   where it stopped.
4. **Always-on computer** **[talk][docs]**: a persistent cloud VM (reported as a
   Firecracker microVM) with a filesystem, terminal and browser. It **sleeps and wakes**
   on demand, so idle cost is close to zero. It belongs to the account and is shared by
   all of that account's bots, so bots are **workflow boundaries, not security
   boundaries** **[docs]**.
5. **Named bots** **[docs]**: each bot has a job, its own chat, memory and preferences.
   Bots can sit in group chats (2–6 bots), message each other, and hand off ownership of
   work.

## 3. The harness

- **Thin client, thick server** **[speaker]**: on the app side the harness is basically
  one tool that sends messages between client and server. All the complexity lives on
  the server, which reuses a coding-agent harness and adds specialised tools. "The best
  UI is none at all."
- **Browser plus code execution** as first-class tools **[speaker]**.
- **A single "send to user" tool** **[talk]**: the agent decides **when to bug the
  user**. Background work stays quiet unless something deserves a message. Too many
  messages is noise; too few and you can't tell what it's doing **[talk]**.
- **Sub-agents** get **fresh working memory** for focused sub-tasks **[talk]**.
- **Tool search** **[talk]**: the prompt doesn't load every tool and skill schema. The
  model searches for and loads tools when it needs them, which keeps the prompt prefix
  small and stable.
- **Auto Review** **[talk][docs]**: Auto mode's classifier, after Claude Code's auto mode.
  Changeless tools and workspace edits run. Known-harmful actions ask the user: deletes,
  force pushes, deploys, credentials, data leaving. A two-stage classifier decides the
  rest. It sees only the user's words and the agent's actions, never tool output.
  - Manual mode asks before every tool call.
  - Approvals for unattended work (a routine, a trigger, another bot) expire after about
    10 minutes.
- **Cost ladder** **[talk]**: try the cheapest option first. For background wakes, a
  small, cheap model decides whether a full turn is needed at all. (This answers the
  most-cited failure: idle bots that wake, think, and decide they have nothing to say,
  which reportedly burned about $100 over one weekend.)
- **Skills** (reusable instructions, saved from a successful task) and **routines** (when
  to run them) **[docs]**. **Plugins** combine connectors, MCP servers and skills
  **[docs]**.

## 4. Context engineering

- **Prompt caching first** **[talk]**: always-on agents call the model constantly, so a
  cache miss is expensive. Keep a **stable, append-only prefix**: system prompt, then
  tools, then history. Put volatile data (time, wake reason) in the newest message, not
  the system prompt. Providers can even pre-warm the cache while the user is typing.
- **Layered memory** **[talk]**:
  1. working context (the current turn)
  2. core bot memory, a small always-in-prompt profile
  3. long-term memory, searched on demand
  4. shared team or account memory
- **Compaction** **[talk]**: when the context gets close to the limit, older turns are
  summarised into a compact block and the recent tail is kept word for word.
- Memory updates should be **visible** to the user, not hidden (a criticism of the
  original design).

## 5. Where this is going

- Many specialised always-on bots working as a team, with the open distributed-systems
  problems of shared computers and shared memory: coordination, contention and
  consistency **[talk]**.
- More event-driven wakes, cheap classifiers for narrow decisions, and fresh instances
  per job **[inferred from talk and the critiques of it]**.

## Sources

- Lee Robinson, chapter list for the lecture: <https://x.com/leerob/status/2108650243365736855>
- Lee Robinson on Grok Bot's technical decisions: <https://x.com/leerob/status/2089169319099777364>
- YouTube listing: <https://www.youtube.com/watch?v=L1OBRtfPS34>
- Slide write-up (not reachable from the build env): <https://firesidealpha.substack.com/p/spacexs-lee-robinson-at-stanford>
- Bad Influence daily summary of the lecture notes: <https://badinfluence.news/daily/2026-10-10>
- Builder.io critique: <https://www.builder.io/blog/grokbot-review>
- Grok Bot docs: <https://docs.x.ai/grok-bot/overview>, <https://docs.x.ai/grok-bot/skills-routines-and-automations>, <https://docs.x.ai/grok-bot/approvals-security-and-privacy>, <https://docs.x.ai/grok-bot/bots>, <https://docs.x.ai/grok-bot/chat-and-collaboration>
- Architecture write-ups: <https://codepick.dev/en/guides/grok-bot-architecture/>, <https://www.vellum.ai/blog/official-grok-bot-breakdown>, <https://thearchitecturedeepdive.blog/articles/grok-bot-architecture.html>
- Lecture-derived building blocks list: <https://github.com/syv-ai/holi/issues/46>
