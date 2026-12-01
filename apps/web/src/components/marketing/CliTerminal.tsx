// The landing page's terminal previews, drawn with Terminal Animation (components/ui/terminal-animation).
// The output copies the CLI's real formats (apps/cli/src/index.ts): send streams the bot's tool
// calls and approvals, approvals lists what's waiting, approve decides one, status lists bots.
import { cn } from "@/lib/utils";
import {
  TerminalAnimationBlinkingCursor,
  TerminalAnimationCommandBar,
  TerminalAnimationContainer,
  TerminalAnimationContent,
  TerminalAnimationOutput,
  TerminalAnimationRoot,
  TerminalAnimationTabList,
  TerminalAnimationTabTrigger,
  TerminalAnimationTitleBar,
  TerminalAnimationTrailingPrompt,
  TerminalAnimationWindow,
  type TabContent,
} from "@/components/ui/terminal-animation";

const ok = "text-term-ok";
const dim = "text-term-faint";
const warn = "text-term-warn";
const brand = "text-term-brand";

/** One task, start to finish: ask, get asked, approve, check in. */
const CLI: TabContent[] = [
  {
    label: "send",
    command: 'shipwith send primary "triage my inbox every weekday at 9"',
    lines: [
      { text: "  ⚙ create_routine Inbox triage", color: dim, delay: 500 },
      { text: "⛵ Primary Done. I'll go through your inbox at 09:00 on weekdays and only ping you about what needs a reply.", color: "text-term-fg", delay: 700 },
      { text: "  4 steps · $0.0031", color: dim, delay: 200 },
    ],
  },
  {
    label: "approvals",
    command: "shipwith approvals",
    lines: [
      { text: "⚠ ap_7kq2  🛠 Builder  supabase_apply_migration: add_workspaces", color: warn, delay: 450 },
      { text: "   Auto Review: writes to the production database; 4 new tables, no drops", color: dim, delay: 300 },
    ],
  },
  {
    label: "approve",
    command: "shipwith approve ap_7kq2",
    lines: [
      { text: "✓ supabase_apply_migration approved", color: ok, delay: 450 },
      { text: "🛠 Builder → you Applied in 9.9s: workspaces, members, invites, roles.", color: brand, delay: 900 },
    ],
  },
  {
    label: "status",
    command: "shipwith status",
    lines: [
      { text: "server  https://app.shipwith.si  ok  engine=workflows llm=openrouter", color: "text-term-fg", delay: 400 },
      { text: "  ⛵ Primary            idle", color: dim, delay: 120 },
      { text: "  🛠 Builder            working  1 unread", color: brand, delay: 120 },
      { text: "  🦉 Researcher         idle", color: dim, delay: 120 },
    ],
  },
];

/** The CLI walkthrough: four tabs that play in turn until someone picks one. */
export function CliTerminal({ className }: { className?: string }) {
  return (
    <TerminalAnimationRoot tabs={CLI} startOnView autoAdvance={2600} hideCursorOnComplete={false} className={cn("w-full min-w-0", className)}>
      <TerminalAnimationContainer>
        <TerminalAnimationWindow minHeight="21rem">
          <TerminalAnimationTitleBar>
            <span className="text-[12px] text-term-faint">~ shipwith</span>
          </TerminalAnimationTitleBar>
          <TerminalAnimationContent className="min-h-0">
            <Prompt>
              <TerminalAnimationCommandBar className="text-term-fg" />
            </Prompt>
            <TerminalAnimationOutput className="mt-1 space-y-0.5" />
            <TerminalAnimationTrailingPrompt className="mt-1">
              <Prompt>
                <TerminalAnimationBlinkingCursor />
              </Prompt>
            </TerminalAnimationTrailingPrompt>
          </TerminalAnimationContent>
          <div className="flex justify-center px-4 pb-4">
            <TerminalAnimationTabList className="flex flex-wrap items-center justify-center gap-0.5 rounded-lg border border-term-border p-1">
              {CLI.map((t, i) => (
                <TerminalAnimationTabTrigger
                  key={t.label}
                  index={i}
                  className={cn(
                    "rounded-md px-3 py-1 font-mono text-[12px] transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-term-brand",
                    "data-[state=active]:bg-term-brand data-[state=active]:text-brand-foreground data-[state=inactive]:text-term-dim data-[state=inactive]:hover:text-term-fg",
                  )}
                >
                  {t.label}
                </TerminalAnimationTabTrigger>
              ))}
            </TerminalAnimationTabList>
          </div>
        </TerminalAnimationWindow>
      </TerminalAnimationContainer>
    </TerminalAnimationRoot>
  );
}

/** "A computer to work on": clone, then test, on the bot's own machine. */
const COMPUTER: TabContent[] = [
  {
    label: "clone",
    command: "git clone github.com/acme/api && cd api",
    lines: [
      { text: "Cloning into 'api'...", color: dim, delay: 350 },
      { text: "Receiving objects: 100% (1284/1284), done.", color: dim, delay: 400 },
    ],
  },
  {
    label: "test",
    command: "npm test",
    lines: [
      { text: "  ✓ routes/workspaces.test.ts (38)", color: ok, delay: 300 },
      { text: "  ✓ db/migrations.test.ts (12)", color: ok, delay: 200 },
      { text: "  Tests  214 passed (214)  3.1s", color: ok, delay: 300 },
    ],
  },
];

export function ComputerTerminal({ className }: { className?: string }) {
  return (
    <TerminalAnimationRoot tabs={COMPUTER} startOnView autoAdvance={900} loop={false} hideCursorOnComplete={false} className={cn("w-full min-w-0", className)} aria-label="The computer's terminal">
      <TerminalAnimationWindow minHeight="9.5rem">
        <TerminalAnimationContent className="px-4 py-3 text-[12px]">
          <Prompt>
            <TerminalAnimationCommandBar className="text-term-fg" />
          </Prompt>
          <TerminalAnimationOutput className="mt-0.5" />
          <TerminalAnimationTrailingPrompt className="mt-0.5">
            <Prompt>
              <TerminalAnimationBlinkingCursor />
            </Prompt>
          </TerminalAnimationTrailingPrompt>
        </TerminalAnimationContent>
      </TerminalAnimationWindow>
    </TerminalAnimationRoot>
  );
}

function Prompt({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <span aria-hidden className="shrink-0 text-term-brand select-none">
        $
      </span>
      {children}
    </div>
  );
}
