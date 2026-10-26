// Kobra demos for /brand: see _demo.tsx. The agents-b group: Code Block, Task List, Chat Input,
// Plan Card, Question Card, Message, Message Scroller (Agents) and Item, Attachment (Content).
import { Fragment, useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";
import { Segmented } from "@/components/ui";
import { ChevronRight, Database, ExternalLink, FileText, Heart, KeyRound, Bell, Copy, RotateCcw, Rocket, Settings, X } from "@/components/icons-kobra";
import { Button } from "@/components/kobra/button";
import { Badge } from "@/components/kobra/badge";
import { CodeBlock, type CodeLanguage } from "@/components/kobra/code-block";
import { TaskList, TaskListItem, type TaskStatus } from "@/components/kobra/task-list";
import { ChatInput, type ChatInputAttachment, type ChatInputMessage } from "@/components/kobra/chat-input";
import { PlanCard, type PlanStatus } from "@/components/kobra/plan-card";
import { QuestionCard, type Answers, type Question } from "@/components/kobra/question-card";
import { Message, MessageActions, MessageAvatar, MessageBubble, MessageContent, MessageGroup, MessageTime } from "@/components/kobra/message";
import {
  MessageScroller,
  MessageScrollerActions,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerViewport,
} from "@/components/kobra/message-scroller";
import { Item, ItemActions, ItemContent, ItemDescription, ItemFooter, ItemGroup, ItemHeader, ItemMedia, ItemSeparator, ItemTitle } from "@/components/kobra/item";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentFile,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentProgress,
  AttachmentTitle,
  type AttachmentState,
} from "@/components/kobra/attachment";
import { PEOPLE, Stage, Variant, Variants, photo, type KobraDemo } from "./_demo";

/* ================================================================ Code Block */

const SAMPLES: Record<CodeLanguage, { filename: string; code: string }> = {
  ts: {
    filename: "retry.ts",
    code: `// Retry a flaky call with exponential backoff.
export async function retry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 2 ** i * 250));
    }
  }
  throw lastError;
}`,
  },
  tsx: {
    filename: "RunBadge.tsx",
    code: `import type { Run } from "@/lib/runs";

/* One run, as the board shows it. */
export function RunBadge({ run, compact = false }: { run: Run; compact?: boolean }) {
  const label = run.status === "done" ? "Shipped" : \`Running \${run.step} of \${run.steps}\`;
  return (
    <span className="chip" data-status={run.status} title={run.title}>
      {compact ? null : <Spinner size={12} />}
      {label}
    </span>
  );
}`,
  },
  js: {
    filename: "deploy.config.js",
    code: `export default {
  name: "shipwith-web",
  regions: ["iad", "fra", "sin"],
  // Keep one warm instance per region; the cold start is about 400 ms.
  minInstances: 1,
  env: { NODE_ENV: "production", LOG_LEVEL: process.env.LOG_LEVEL ?? "info", FEATURE_FLAGS: "composer-v2,plan-card,question-card,voice-mode" },
};`,
  },
  jsx: {
    filename: "Greeting.jsx",
    code: `export const Greeting = ({ name, unread = 0 }) => (
  <p className="text-sm">
    Morning, {name}. You have <strong>{unread}</strong> runs waiting.
  </p>
);`,
  },
};

function CodeBlockDemo() {
  const [lang, setLang] = useState<CodeLanguage>("ts");
  const [lines, setLines] = useState<"Line numbers" | "No numbers">("Line numbers");
  const s = SAMPLES[lang];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3">
        <Segmented value={lang} options={["ts", "tsx", "js", "jsx"] as const} onChange={setLang} className="w-full max-w-64" />
        <Segmented value={lines} options={["Line numbers", "No numbers"] as const} onChange={setLines} className="w-full max-w-72" />
      </div>
      <Stage minHeight={300}>
        <CodeBlock code={s.code} filename={s.filename} language={lang} lineNumbers={lines === "Line numbers"} className="max-w-xl" />
      </Stage>
      <Variants>
        <Variant label="No file name, download off">
          <CodeBlock code={`const total = items.reduce((sum, item) => sum + item.price, 0);`} download={false} />
        </Variant>
        <Variant label="Named download, one long line">
          <CodeBlock
            code={`export const ALLOWED_ORIGINS = ["https://app.shipwith.si", "https://shipwith.si", "http://localhost:5173", "http://localhost:8787"];`}
            filename="cors.ts"
            download="allowed-origins.ts"
          />
        </Variant>
      </Variants>
    </div>
  );
}

/* ================================================================ Task List */

const TASKS = ["Scaffold the worker and its routes", "Write the migration for workspaces", "Wire the GitHub webhook", "Add the plan approval step", "Open the pull request"];

function TaskListDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "100px" });
  const [{ index, progress }, setRun] = useState({ index: 0, progress: 0 });
  const finished = index >= TASKS.length;

  useEffect(() => {
    if (!inView || finished) return;
    const t = window.setInterval(() => {
      const step = 4 + Math.random() * 9;
      setRun((r) => (r.progress + step >= 100 ? { index: r.index + 1, progress: 0 } : { index: r.index, progress: r.progress + step }));
    }, 140);
    return () => window.clearInterval(t);
  }, [inView, finished]);

  const status = (i: number): TaskStatus => (i < index ? "done" : i === index ? "active" : "pending");
  return (
    <div ref={ref} className="space-y-6">
      <Stage minHeight={260} className="flex-col gap-4">
        <TaskList>
          {TASKS.map((t, i) => (
            <TaskListItem key={t} status={status(i)} progress={i === index ? progress : undefined}>
              {t}
            </TaskListItem>
          ))}
        </TaskList>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRun({ index: 0, progress: 0 })}
        >
          <RotateCcw />
          Replay
        </Button>
      </Stage>
      <Variants>
        <Variant label="Empty">
          <TaskList />
        </Variant>
        <Variant label="All done">
          <TaskList title="Ship the composer">
            <TaskListItem status="done">Draft the component</TaskListItem>
            <TaskListItem status="done">Write the stories</TaskListItem>
            <TaskListItem status="done">Merge to main</TaskListItem>
          </TaskList>
        </Variant>
        <Variant label="Collapsed">
          <TaskList defaultOpen={false} title="Tidy the notifications">
            <TaskListItem status="done">Group by agent</TaskListItem>
            <TaskListItem status="active" progress={40}>
              Mark read on open
            </TaskListItem>
          </TaskList>
        </Variant>
        <Variant label="Long text">
          <TaskList title="A long title that has to truncate before it reaches the count on the right">
            <TaskListItem status="active" progress={63}>
              Reconcile every Stripe subscription with the entitlements table, including the ones created during the 2024 migration window
            </TaskListItem>
            <TaskListItem>Email the three customers whose invoices were double-counted</TaskListItem>
          </TaskList>
        </Variant>
      </Variants>
    </div>
  );
}

/* ================================================================ Chat Input */

function ChatInputDemo() {
  const [mode, setMode] = useState<"Live" | "Loading" | "Disabled">("Live");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [last, setLast] = useState<ChatInputMessage | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const send = (m: ChatInputMessage) => {
    setLast(m);
    setLoading(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setLoading(false), 3000);
  };
  const preset: ChatInputAttachment[] = [
    { id: "a", name: "storefront.png", size: 1_840_000, url: photo(42, 160, 160), state: "done" },
    { id: "b", name: "q3-forecast.xlsx", size: 319_000, state: "uploading", progress: 46 },
    { id: "c", name: "contract-v3.pdf", size: 88_000, state: "error" },
  ];
  return (
    <div className="space-y-6">
      <Segmented value={mode} options={["Live", "Loading", "Disabled"] as const} onChange={setMode} className="w-full max-w-80" />
      <Stage minHeight={200} className="flex-col gap-4 pb-12">
        <ChatInput
          value={text}
          onValueChange={setText}
          onSend={send}
          loading={mode === "Loading" || loading}
          onStop={() => {
            window.clearTimeout(timer.current);
            setLoading(false);
            if (mode === "Loading") setMode("Live");
          }}
          disabled={mode === "Disabled"}
          onListeningChange={(on, source) => {
            // Voice mode is simulated here: when it ends, drop in a transcript.
            if (!on && source === "voice") setText((t) => (t ? `${t} ` : "") + "Draft the release notes for 0.4 and keep them under ten lines.");
          }}
        />
        <p className="min-h-5 text-center text-[13px] text-muted-foreground" aria-live="polite">
          {last
            ? `Sent to ${last.model}: “${last.text || "(attachments only)"}”${last.attachments.length ? ` with ${last.attachments.length} file${last.attachments.length === 1 ? "" : "s"}` : ""}${last.connectors.length ? `, using ${last.connectors.join(", ")}` : ""}`
            : "Type and press Enter, press the waveform for voice mode, or the mic to dictate."}
        </p>
      </Stage>
      <Variant label="With attachments: done, uploading, failed">
        <ChatInput defaultAttachments={preset} defaultValue="Compare these with last quarter" />
      </Variant>
    </div>
  );
}

/* ================================================================ Plan Card */

const PLAN = {
  title: "Search across every project",
  description: "Index projects, runs and messages, and put them behind ⌘K. Matches in titles rank above matches in bodies, and results are cached per workspace.",
  todos: ["Extract text from runs and messages", "Build the search index", "Add the /search endpoint", "Rank titles above bodies", "Cache results per workspace", "Reindex on every deploy"],
  steps: [
    { title: "Extract", detail: "A worker reads runs and messages in batches of 500 and strips markup." },
    { title: "Index", detail: "Write a trigram index in D1; titles and bodies are separate columns so they can be weighted." },
    { title: "Serve", detail: "GET /search?q= returns the top 20, with highlights." },
    { title: "Cache", detail: "KV, keyed by workspace and query, for five minutes." },
    { title: "Keep fresh", detail: "A deploy hook reindexes changed projects." },
  ],
};

function PlanCardDemo() {
  const [status, setStatus] = useState<PlanStatus>("pending");
  const [run, setRun] = useState(0);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={status} options={["pending", "approved", "rejected", "expired"] as const} onChange={setStatus} className="w-full max-w-md" />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setStatus("pending");
            setRun((r) => r + 1);
          }}
        >
          <RotateCcw />
          Restart countdown
        </Button>
      </div>
      <Stage minHeight={380}>
        <PlanCard key={run} {...PLAN} status={status} onStatusChange={setStatus} />
      </Stage>
      <Variants>
        <Variant label="Short plan, auto-approve off">
          <PlanCard title="Rename the staging bucket" description="Move drake-staging to shipwith-staging and update the two workers that read it." todos={["Copy objects", "Point the workers at the new bucket"]} autoApprove={0} hotkey={false} />
        </Variant>
        <Variant label="Long title, no description">
          <PlanCard title="Migrate every workspace from the legacy billing tables to the new entitlements model" todos={["Backfill entitlements", "Dual-write for a week"]} autoApprove={0} hotkey={false} defaultStatus="expired" />
        </Variant>
      </Variants>
    </div>
  );
}

/* ================================================================ Question Card */

const QUESTIONS: Question[] = [
  { id: "store", question: "Where should the search index live?", hint: "Every keystroke in ⌘K queries it, so this is the hot path.", options: ["D1, next to the app data", "KV, rebuilt nightly", "Durable Object per workspace", "An external search service"] },
  { id: "scope", question: "Should archived projects show up?", hint: "Archived work is about a third of all runs.", options: ["Yes, ranked lower", "No, leave them out"] },
  { id: "rollout", question: "How should it roll out?", hint: "A flag lets it reach some workspaces before all of them.", options: ["Behind a flag, 10% first", "To everyone at once", "Staff workspaces first"] },
];

function QuestionCardDemo() {
  const [mode, setMode] = useState<"Live" | "Disabled" | "Empty">("Live");
  const [answers, setAnswers] = useState<Answers>({});
  const [key, setKey] = useState(0);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={mode} options={["Live", "Disabled", "Empty"] as const} onChange={setMode} className="w-full max-w-80" />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setAnswers({});
            setKey((k) => k + 1);
          }}
        >
          <RotateCcw />
          Reset
        </Button>
      </div>
      <Stage minHeight={420}>
        <QuestionCard key={key} questions={mode === "Empty" ? [] : QUESTIONS} value={answers} onValueChange={setAnswers} disabled={mode === "Disabled"} />
      </Stage>
      <p className="text-[13px] text-muted-foreground">Hover or focus the card, then press A–E to choose, ↑↓ to move, and ⌘↵ (Ctrl+Enter) for Next.</p>
    </div>
  );
}

/* ================================================================ Message */

function MessageDemo() {
  const [maya, leo] = PEOPLE;
  return (
    <Variants>
      <Variant label="Theirs: tap the bubble for the time">
        <MessageGroup className="max-w-80">
          <Message sentAt="Today, 9:41">
            <MessageAvatar src={maya!.photo} name={maya!.name} />
            <MessageContent>
              <MessageBubble>Every component on /brand now renders from the real code.</MessageBubble>
            </MessageContent>
          </Message>
        </MessageGroup>
      </Variant>
      <Variant label="Yours: stacked, with the time">
        <MessageGroup className="max-w-80">
          <Message align="end">
            <MessageContent>
              <MessageBubble>Nice. Does that include the iPhone mockups?</MessageBubble>
            </MessageContent>
          </Message>
          <Message align="end" sentAt="Today, 9:42" defaultRevealed>
            <MessageContent>
              <MessageBubble>And dark mode?</MessageBubble>
            </MessageContent>
          </Message>
        </MessageGroup>
      </Variant>
      <Variant label="Initials fallback, long text">
        <MessageGroup className="max-w-80">
          <Message sentAt="Yesterday, 18:03">
            <MessageAvatar name={leo!.name} />
            <MessageContent>
              <MessageBubble>
                The preview lives at https://preview-4821.shipwith-web.pages.dev/brand?section=kobra&amp;theme=dark-and-light-at-once and it wraps instead of
                overflowing.
              </MessageBubble>
            </MessageContent>
          </Message>
        </MessageGroup>
      </Variant>
      <Variant label="Agent reply: ghost bubble with actions">
        <MessageGroup className="max-w-80">
          <Message>
            <MessageAvatar name="shipwith">
              <Rocket weight="fill" className="size-4 text-foreground" />
            </MessageAvatar>
            <MessageContent>
              <MessageBubble variant="ghost">Merged PR 214. The deploy finished in 41 s and the smoke tests pass.</MessageBubble>
              <MessageActions>
                <Button variant="ghost" size="icon-xs" aria-label="Copy" title="Copy">
                  <Copy />
                </Button>
                <Button variant="ghost" size="icon-xs" aria-label="Retry" title="Retry">
                  <RotateCcw />
                </Button>
              </MessageActions>
              <MessageTime>Today, 9:44</MessageTime>
            </MessageContent>
          </Message>
        </MessageGroup>
      </Variant>
    </Variants>
  );
}

/* ================================================================ Message Scroller */

type Line = { id: number; from: "me" | "agent"; text: string };
const SCRIPT: Omit<Line, "id">[] = [
  { from: "me", text: "Why did last night's deploy take eleven minutes?" },
  { from: "agent", text: "The build cache missed. A lockfile change invalidated it, so every package compiled from scratch." },
  { from: "agent", text: "The upload itself took 40 seconds, about as usual." },
  { from: "me", text: "Which change touched the lockfile?" },
  { from: "agent", text: "PR 209, which bumped the motion library from 14.2 to 14.3. It pulled in a new peer dependency, and that changed the hash." },
  { from: "me", text: "Can we stop that from happening again?" },
  { from: "agent", text: "Yes: key the cache on the lockfile per workspace package instead of the root one. Only the web app would have rebuilt." },
  { from: "me", text: "Do it, and open a PR." },
  { from: "agent", text: "Opened PR 215. The next deploy should take under three minutes." },
  { from: "me", text: "Thanks. Ping me when it lands." },
  { from: "agent", text: "Will do. I'll post the build time in #deploys too." },
];

function MessageScrollerDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "100px" });
  const [count, setCount] = useState(4);
  const lines = SCRIPT.slice(0, count).map((l, i) => ({ ...l, id: i }));
  const done = count >= SCRIPT.length;
  useEffect(() => {
    if (!inView || done) return;
    const t = window.setTimeout(() => setCount((c) => c + 1), 2600);
    return () => window.clearTimeout(t);
  }, [inView, done, count]);

  return (
    <div ref={ref} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setCount((c) => Math.min(SCRIPT.length, c + 1))} disabled={done}>
          Add a message
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setCount(4)}>
          <RotateCcw />
          Replay
        </Button>
        <span className="self-center text-[13px] text-muted-foreground">Scroll up while it runs: new messages are counted instead of pulling you down.</span>
      </div>
      <MessageScroller className="mx-auto h-[26rem] max-w-xl rounded-xl border bg-card">
        <MessageScrollerViewport aria-label="Deploy conversation">
          <MessageScrollerContent>
            {lines.map((l) => (
              <MessageScrollerItem key={l.id}>
                {l.from === "me" ? (
                  <Message align="end">
                    <MessageContent>
                      <MessageBubble>{l.text}</MessageBubble>
                    </MessageContent>
                  </Message>
                ) : (
                  <div className="max-w-[92%]">
                    <p className="text-sm leading-relaxed text-foreground">{l.text}</p>
                    <MessageScrollerActions text={l.text} onRetry={() => undefined} />
                  </div>
                )}
              </MessageScrollerItem>
            ))}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton direction="start" />
        <MessageScrollerButton />
      </MessageScroller>
    </div>
  );
}

/* ================================================================ Item */

function Favourite({ label }: { label: string }) {
  const [on, setOn] = useState(false);
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Favourite ${label}`} aria-pressed={on} title="Favourite" onClick={() => setOn((v) => !v)} data-sound={on ? "toggleOff" : "toggleOn"}>
      <Heart weight={on ? "fill" : "regular"} className={on ? "text-chart-7" : undefined} />
    </Button>
  );
}

function ItemDemo() {
  return (
    <div className="space-y-6">
      <Variants>
        {(["default", "outline", "muted"] as const).map((v) => (
          <Variant key={v} label={`Variant: ${v}`}>
            <Item variant={v} className="max-w-sm">
              <ItemMedia variant="icon">
                <FileText />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>Design tokens</ItemTitle>
                <ItemDescription>Updated 2 hours ago</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Favourite label="Design tokens" />
              </ItemActions>
            </Item>
          </Variant>
        ))}
        <Variant label="Size: sm, as a link">
          <Item variant="outline" size="sm" className="max-w-sm" render={<a href="#kobra-item" />}>
            <ItemMedia>
              <ExternalLink />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>Open the changelog</ItemTitle>
            </ItemContent>
            <ItemActions>
              <ChevronRight className="size-4 text-muted-foreground" />
            </ItemActions>
          </Item>
        </Variant>
        <Variant label="Avatar and image media">
          <ItemGroup className="w-full max-w-sm">
            <Item variant="outline">
              <ItemMedia variant="avatar">
                <img src={PEOPLE[2]!.photo} alt="" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{PEOPLE[2]!.name}</ItemTitle>
                <ItemDescription>Reviewing PR 214</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button variant="outline" size="sm">
                  Message
                </Button>
              </ItemActions>
            </Item>
            <Item variant="outline">
              <ItemMedia variant="image">
                <img src={photo(180, 120, 120)} alt="" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>
                  Landing hero
                  <Badge size="sm" tone="success">
                    Live
                  </Badge>
                </ItemTitle>
                <ItemDescription>1440 × 900, exported yesterday</ItemDescription>
              </ItemContent>
            </Item>
          </ItemGroup>
        </Variant>
        <Variant label="Header, footer and long text">
          <Item variant="muted" className="max-w-sm">
            <ItemHeader>
              <span className="font-mono text-[11px] tracking-wide text-tertiary uppercase">Run 4821</span>
              <Badge size="sm" tone="warning">
                Running
              </Badge>
            </ItemHeader>
            <ItemContent>
              <ItemTitle>Reconcile every Stripe subscription with the entitlements table before the billing run</ItemTitle>
              <ItemDescription>
                Started by the billing agent after the nightly sync found 14 mismatches between the two systems; the agent will open a PR with the fixes and a summary of what changed.
              </ItemDescription>
            </ItemContent>
            <ItemFooter>
              <span>Step 3 of 7</span>
              <span>4 min</span>
            </ItemFooter>
          </Item>
        </Variant>
      </Variants>
      <Variants>
        <Variant label="Settings group with separators">
          <ItemGroup className="w-full max-w-sm gap-0 rounded-xl border bg-card p-1">
            {[
              { icon: <Bell />, title: "Notifications", d: "Needs you, scheduled, everything else" },
              { icon: <KeyRound />, title: "API keys", d: "2 active" },
              { icon: <Database />, title: "Database", d: "Supabase, connected" },
              { icon: <Settings />, title: "Workspace", d: "shipwith" },
            ].map((r, i, all) => (
              <Fragment key={r.title}>
                <Item size="sm" render={<button type="button" />}>
                  <ItemMedia variant="icon">{r.icon}</ItemMedia>
                  <ItemContent>
                    <ItemTitle>{r.title}</ItemTitle>
                    <ItemDescription>{r.d}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </ItemActions>
                </Item>
                {i < all.length - 1 && <ItemSeparator className="my-0" />}
              </Fragment>
            ))}
          </ItemGroup>
        </Variant>
        <Variant label="Empty group">
          <ItemGroup className="w-full max-w-sm">
            <div className="rounded-xl border border-dashed border-strong p-6 text-center text-sm text-muted-foreground">No favourites yet. Press the heart on any file to keep it here.</div>
          </ItemGroup>
        </Variant>
      </Variants>
    </div>
  );
}

/* ================================================================ Attachment */

type DemoFile = { id: string; name: string; bytes: number; src?: string; state: AttachmentState; progress?: number };
const FILES: DemoFile[] = [
  { id: "1", name: "cover-shot.png", bytes: 1_890_000, src: photo(29, 160, 160), state: "done" },
  { id: "2", name: "brand-guidelines.pdf", bytes: 254_000, state: "done" },
  { id: "3", name: "series-a-deck.pptx", bytes: 4_400_000, state: "done" },
  { id: "4", name: "contract-v3.docx", bytes: 88_000, state: "done" },
  { id: "5", name: "q3-forecast.xlsx", bytes: 319_000, state: "done" },
  { id: "6", name: "release-assets.zip", bytes: 22_400_000, state: "uploading", progress: 8 },
  { id: "7", name: "migrate.sql", bytes: 6_100, state: "error" },
  { id: "8", name: "quarterly-board-presentation-with-appendix-and-speaker-notes-final-v7.pdf", bytes: 9_800_000, state: "done" },
];

function AttachmentDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "100px" });
  const [files, setFiles] = useState(FILES);
  const uploading = files.some((f) => f.state === "uploading");
  useEffect(() => {
    if (!inView || !uploading) return;
    const t = window.setInterval(() => {
      setFiles((all) =>
        all.map((f) => {
          if (f.state !== "uploading") return f;
          const p = (f.progress ?? 0) + 3 + Math.random() * 7;
          return p >= 100 ? { ...f, state: "done", progress: 100 } : { ...f, progress: p };
        }),
      );
    }, 220);
    return () => window.clearInterval(t);
  }, [inView, uploading]);

  return (
    <div ref={ref} className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setFiles(FILES)}>
          <RotateCcw />
          Reset
        </Button>
      </div>
      <AttachmentGroup>
        {files.map((f) => (
          <AttachmentFile
            key={f.id}
            name={f.name}
            bytes={f.bytes}
            src={f.src}
            state={f.state}
            progress={f.progress}
            onRemove={() => setFiles((all) => all.filter((x) => x.id !== f.id))}
            onRetry={() => setFiles((all) => all.map((x) => (x.id === f.id ? { ...x, state: "uploading", progress: 0 } : x)))}
          />
        ))}
      </AttachmentGroup>
      {files.length === 0 && <p className="text-sm text-muted-foreground">Every file removed. Reset to bring them back.</p>}
      <Variants cols={3}>
        <Variant label="Sizes: default, sm, xs">
          <div className="flex flex-col items-start gap-2">
            {(["default", "sm", "xs"] as const).map((s) => (
              <AttachmentFile key={s} size={s} name="notes.md" bytes={2_300} onRemove={() => undefined} />
            ))}
          </div>
        </Variant>
        <Variant label="Vertical, idle (not sent yet)">
          <Attachment orientation="vertical">
            <AttachmentMedia src={photo(1015, 320, 240)} />
            <AttachmentContent>
              <AttachmentTitle>fjord-at-dawn.jpg</AttachmentTitle>
              <AttachmentDescription>3.1 MB</AttachmentDescription>
            </AttachmentContent>
            <AttachmentActions>
              <AttachmentAction aria-label="Remove fjord-at-dawn.jpg">
                <X weight="bold" />
              </AttachmentAction>
            </AttachmentActions>
          </Attachment>
          <Attachment orientation="vertical" state="idle">
            <AttachmentMedia name="schema.ts" />
            <AttachmentContent>
              <AttachmentTitle>schema.ts</AttachmentTitle>
              <AttachmentDescription>Waiting to send</AttachmentDescription>
            </AttachmentContent>
          </Attachment>
        </Variant>
        <Variant label="As a link, uploading by hand">
          <div className="flex flex-col items-start gap-2">
            <Attachment render={<a href={photo(29, 1600, 1200)} target="_blank" rel="noreferrer" />}>
              <AttachmentMedia name="cover-shot.png" src={photo(29, 160, 160)} />
              <AttachmentContent>
                <AttachmentTitle>cover-shot.png</AttachmentTitle>
                <AttachmentDescription>Open in a new tab</AttachmentDescription>
              </AttachmentContent>
            </Attachment>
            <Attachment state="uploading" progress={64}>
              <AttachmentMedia name="recording.m4a" />
              <AttachmentContent>
                <AttachmentTitle>recording.m4a</AttachmentTitle>
                <AttachmentDescription />
              </AttachmentContent>
              <AttachmentProgress />
            </Attachment>
          </div>
        </Variant>
      </Variants>
    </div>
  );
}

/* ================================================================ list */

export const demos: KobraDemo[] = [
  {
    slug: "code-block",
    name: "Code Block",
    category: "Agents",
    description: "Syntax-highlighted code with actions.",
    differences: "Highlighting is our own small tokenizer (not Shiki), coloured with the chart hues so it follows light and dark. The header falls back to the language name when there's no file name, and download takes a file name. No tooltips: the buttons use titles and labels.",
    render: () => <CodeBlockDemo />,
  },
  {
    slug: "task-list",
    name: "Task List",
    category: "Agents",
    description: "A task list an agent works through.",
    differences: "Composed from TaskListItem children (status and progress per item); the header counts them. The finished state turns the ring into a green check. Adds an empty state and long-text wrapping.",
    render: () => <TaskListDemo />,
  },
  {
    slug: "chat-input",
    name: "Chat Input",
    category: "Agents",
    description: "A composer for prompting an agent, built on Voice Glow and ElevenLabs UI.",
    differences:
      "Original build: no ElevenLabs. The voice glow is a CSS conic band on the border plus a blurred bloom (chart hues), not Kobra's canvas and SVG displacement. Voice mode is simulated; the mic asks for the microphone and draws real levels, with a note when it's refused. The send button is ink, not blue. Adds connectors in the + menu and a loading (stop) state.",
    render: () => <ChatInputDemo />,
  },
  {
    slug: "plan-card",
    name: "Plan Card",
    category: "Agents",
    description: "A plan an agent is asking to run.",
    differences: "Adds a Reject button and explicit approved / rejected / expired footers with Undo or Ask again. The countdown ring is green and turns into a cancel cross on hover or focus. The download is a Markdown file of the plan.",
    render: () => <PlanCardDemo />,
  },
  {
    slug: "question-card",
    name: "Question Card",
    category: "Agents",
    description: "A question an agent needs answered before it continues.",
    differences: "Adds Back, a review step where any answer can be edited before sending, and a sent state. Letter keys work while the card is hovered or focused, so two cards on a page don't fight.",
    render: () => <QuestionCardDemo />,
  },
  {
    slug: "message",
    name: "Message",
    category: "Agents",
    description: "A structured conversation message.",
    differences: "Your bubbles are ink pills and theirs are tone (our chat), not blue and grey. Ships a seventh part, MessageGroup, and a ghost bubble for long agent replies; actions show on hover and stay visible on touch.",
    render: () => <MessageDemo />,
  },
  {
    slug: "message-scroller",
    name: "Message Scroller",
    category: "Agents",
    description: "Conversation scrolling with edge controls.",
    differences: "The bottom pill counts unseen messages; the top pill appears only while scrolling up. Reply actions are a part of their own (MessageScrollerActions) rather than living in the bubble.",
    render: () => <MessageScrollerDemo />,
  },
  {
    slug: "item",
    name: "Item",
    category: "Content",
    description: "A flexible row for lists and settings.",
    differences: "Kobra's xs size isn't in its public props, so we ship default and sm. Media adds an avatar variant; the favourite heart is the rose chart hue.",
    render: () => <ItemDemo />,
  },
  {
    slug: "attachment",
    name: "Attachment",
    category: "Content",
    description: "A compact file attachment presentation.",
    differences: "Type tiles use our Phosphor file glyphs tinted with the chart hues. Adds AttachmentFile, a one-line convenience, and keeps actions visible on touch screens and in the error state.",
    render: () => <AttachmentDemo />,
  },
];
