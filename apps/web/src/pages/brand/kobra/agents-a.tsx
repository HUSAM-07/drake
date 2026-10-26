// Kobra demos for /brand, Agents (part one): Reasoning Steps, Chat History, Trace Waterfall,
// File Diff, Image Generation, Document Agent, Streaming Text, Inline Citations. See _demo.tsx.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useInView } from "motion/react";
import { Segmented } from "@/components/ui";
import { ServiceIcon } from "@/components/Brand";
import { ArrowUp, ChevronDown, Mic, Plus, RotateCcw, Search } from "@/components/icons-kobra";
import { Button } from "@/components/kobra/button";
import { ReasoningSteps } from "@/components/kobra/reasoning-steps";
import { ChatHistory, ChatHistoryTrigger, type ChatHistoryMessage } from "@/components/kobra/chat-history";
import { TraceWaterfall, type TraceSpan } from "@/components/kobra/trace-waterfall";
import { FileDiff } from "@/components/kobra/file-diff";
import { ImageGeneration } from "@/components/kobra/image-generation";
import {
  DocumentAgent,
  DocumentAgentComposer,
  DocumentAgentDocument,
  DocumentAgentMessage,
  DocumentAgentPanel,
  DocumentAgentPassage,
  DocumentAgentReference,
  DocumentAgentSection,
  DocumentAgentSource,
  DocumentAgentTitle,
  DocumentAgentToolbar,
  type DocumentEdit,
} from "@/components/kobra/document-agent";
import { StreamingText } from "@/components/kobra/streaming-text";
import { InlineCitations, type CitationSource } from "@/components/kobra/inline-citations";
import { photo, Stage, Variant, Variants, type KobraDemo } from "./_demo";

function Replay({ onClick, label = "Replay" }: { onClick: () => void; label?: string }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      <RotateCcw />
      {label}
    </Button>
  );
}

// ------------------------------------------------------------------ Reasoning Steps
const RS_STAGES = ["Reading the incident call", "Checking the rollout history", "Drafting the rollout policy"];
const RS_SOURCES = [
  { title: "Mar 4 incident review", icon: <ServiceIcon name="slack" size={16} /> },
  { title: "ENG-2841 rollout policy", icon: <ServiceIcon name="linear" size={16} /> },
  { title: "deploy.yml", icon: <ServiceIcon name="github" size={16} /> },
];
const RS_REASONING = [
  "The outage began when the new build reached every region at once.",
  "Nothing held it back: the canary step was skipped to make the release window.",
  "A 5% canary for 30 minutes would have caught the error rate within ten.",
  "So the policy should make the canary mandatory and block skips without a second approver.",
];

function ReasoningDemo() {
  const [run, setRun] = useState(0);
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <Stage minHeight={300} className="items-start">
        <div className="w-full max-w-[30rem]">
          <ReasoningSteps key={run} stages={RS_STAGES} sources={RS_SOURCES} reasoning={RS_REASONING} onDone={() => setDone(true)} />
        </div>
      </Stage>
      <div className="flex items-center gap-3">
        <Replay onClick={() => (setDone(false), setRun((r) => r + 1))} />
        <span className="text-xs text-muted-foreground" role="status">
          {done ? "Settled: open “Thought for” to see the trail." : "Working…"}
        </span>
      </div>
      <Variants>
        <Variant label="Stages only, quick">
          <ReasoningSteps key={`q${run}`} stages={["Searching the docs", "Reading three pages", "Writing the answer"]} stageMs={900} />
        </Variant>
        <Variant label="Long labels">
          <div className="w-full max-w-72">
            <ReasoningSteps
              key={`l${run}`}
              stages={["Comparing every pricing page the team bookmarked last quarter with this one"]}
              sources={[{ title: "A very long source title that has to truncate somewhere sensible" }]}
              reasoning={["One line of reasoning that is long enough to wrap onto a second line at this width."]}
              stageMs={2200}
            />
          </div>
        </Variant>
      </Variants>
    </div>
  );
}

// ------------------------------------------------------------------ Chat History
const CHAT: ChatHistoryMessage[] = [
  { role: "user", content: "How do I get the standup agent to post before 9?" },
  {
    role: "assistant",
    text: "Give it a schedule in its settings. Under Routines, add a weekday run at 8:30 in your time zone. It reads yesterday's merged pull requests and the board, then posts to the channel you picked.",
    content: (
      <>
        <p>Give it a schedule in its settings. Under Routines, add a weekday run at 8:30 in your time zone.</p>
        <p>Each run does the same three things:</p>
        <ul>
          <li>reads yesterday's merged pull requests and the board,</li>
          <li>writes the summary in the team's voice,</li>
          <li>
            posts it to the channel you picked, as <code>@standup</code>.
          </li>
        </ul>
        <p>It takes about a minute, so 8:30 lands well before nine.</p>
      </>
    ),
  },
  { role: "user", content: "Can it skip public holidays?" },
  {
    role: "assistant",
    content: (
      <>
        <p>Yes. Turn on Skip holidays in the routine and pick the calendar to follow. A skipped run still shows in the history, marked as skipped, so a quiet morning never looks like a failure.</p>
      </>
    ),
  },
  { role: "user", content: "What happens if the run fails at 8:30?" },
  {
    role: "assistant",
    content: (
      <>
        <p>It retries twice, five minutes apart. If the third try fails too, you get a notice under Needs you with the error and a Run again button.</p>
        <p>Nothing posts half-finished: the message only goes out once the summary is complete.</p>
      </>
    ),
  },
  { role: "user", content: "And if I pause the agent for a week while I'm away?" },
  {
    role: "assistant",
    content: (
      <>
        <p>Paused agents skip their routines and keep their settings. When you resume it, the next run picks up from that day; it doesn't post the missed week in one go.</p>
      </>
    ),
  },
];

function Composer() {
  const [text, setText] = useState("");
  return (
    <form onSubmit={(e) => (e.preventDefault(), setText(""))} className="flex items-center gap-0.5 rounded-full border border-border bg-popover p-1 shadow-flyout focus-within:border-strong">
      <button type="button" aria-label="Add files" className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring outline-none">
        <Plus size={18} />
      </button>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask anything" aria-label="Message the agent" className="h-9 min-w-0 flex-1 bg-transparent px-1 text-sm text-foreground outline-none placeholder:text-muted-foreground max-sm:text-base" />
      <span className="flex h-9 shrink-0 items-center gap-1 rounded-full px-2 text-sm text-muted-foreground max-sm:hidden">
        Opus 5.5 <ChevronDown size={12} weight="bold" />
      </span>
      <ChatHistoryTrigger />
      <button type={text ? "submit" : "button"} aria-label={text ? "Send" : "Start voice mode"} className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring outline-none">
        {text ? <ArrowUp size={16} weight="bold" /> : <Mic size={16} />}
      </button>
    </form>
  );
}

function ChatHistoryDemo() {
  const [mode, setMode] = useState<"Conversation" | "Empty">("Conversation");
  return (
    <div className="flex flex-col gap-3">
      <Segmented value={mode} options={["Conversation", "Empty"] as const} onChange={setMode} className="w-fit" />
      <div className="h-[520px] overflow-hidden rounded-lg bg-background">
        <ChatHistory key={mode} messages={mode === "Empty" ? [] : CHAT}>
          <Composer />
        </ChatHistory>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Trace Waterfall
const TRACE: TraceSpan[] = [
  { id: "orch", name: "Orchestrator", kind: "model", model: "Opus 5.5", start: 0, end: 9.4, cost: 0.004, tokens: 900, icon: <ServiceIcon name="claude" size={12} /> },
  { id: "plan", parentId: "orch", name: "Plan the launch", kind: "model", model: "Opus 5.5", start: 0.2, end: 3.8, cost: 0.12, tokens: 8200, icon: <ServiceIcon name="claude" size={12} /> },
  { id: "hand", parentId: "orch", name: "Hand off to research", kind: "handoff", start: 3.9, end: 4.15 },
  { id: "res", parentId: "orch", name: "Researcher", kind: "model", model: "Sonnet 5.5", start: 4.15, end: 8.5, icon: <ServiceIcon name="claude" size={12} /> },
  { id: "ws1", parentId: "res", name: "web_search", kind: "tool", meta: "Linear pricing", start: 4.4, end: 6.6, cost: 0.005, tokens: 1400, icon: <Search /> },
  { id: "ws2", parentId: "res", name: "web_search", kind: "tool", meta: "Notion pricing", start: 6.8, end: 8.3, cost: 0.003, tokens: 900, icon: <Search /> },
  { id: "wri", parentId: "orch", name: "Writer", kind: "model", model: "Sonnet 5.5", start: 4.3, end: 9.3, icon: <ServiceIcon name="claude" size={12} /> },
  { id: "voice", parentId: "wri", name: "Read brand voice", kind: "tool", meta: "Notion", start: 4.6, end: 6.0, tokens: 600, icon: <ServiceIcon name="notion" size={12} /> },
  { id: "frames", parentId: "wri", name: "Read pricing frames", kind: "tool", meta: "Figma", start: 6.2, end: 8.0, tokens: 450, icon: <ServiceIcon name="figma" size={12} /> },
  { id: "wait", parentId: "wri", name: "Wait for research", kind: "wait", start: 8.0, end: 8.5 },
  { id: "draft", parentId: "wri", name: "Draft the page", kind: "model", model: "Sonnet 5.5", start: 8.5, end: 9.25, cost: 0.02, tokens: 2100, icon: <ServiceIcon name="claude" size={12} /> },
];
const TRACE_FAILED: TraceSpan[] = TRACE.map((s) => (s.id === "ws2" ? { ...s, kind: "error", meta: "Notion pricing · 429 rate limited", end: 7.4, cost: 0 } : s));
const SPEEDS = ["0.5×", "1×", "1.5×", "2×", "4×"] as const;

function TraceDemo() {
  const [mode, setMode] = useState<"Live run" | "Failure" | "Empty">("Live run");
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>("1×");
  const [now, setNow] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.1 });
  const spans = mode === "Empty" ? [] : mode === "Failure" ? TRACE_FAILED : TRACE;
  const endAt = 9.6;
  const rate = Number.parseFloat(speed);

  useEffect(() => {
    if (!inView || now >= endAt || mode === "Empty") return;
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = (t - last) / 1000;
      last = t;
      setNow((n) => Math.min(endAt, n + dt * rate));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, rate, mode, now >= endAt]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={ref} className="flex flex-col gap-3">
      <Segmented value={mode} options={["Live run", "Failure", "Empty"] as const} onChange={(m) => (setMode(m), setNow(0))} className="w-fit max-w-full" />
      <TraceWaterfall spans={spans} now={mode === "Empty" ? 0 : now}>
        <div role="radiogroup" aria-label="Playback speed" className="flex rounded-full bg-muted p-[3px]">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={speed === s}
              data-sound="select"
              onClick={() => setSpeed(s)}
              className={`h-6 rounded-full px-2 font-mono text-[11px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${speed === s ? "bg-background text-foreground shadow-card" : "text-muted-foreground hover:text-foreground"}`}
            >
              {s}
            </button>
          ))}
        </div>
        <Button variant="outline" size="icon-sm" aria-label="Restart the trace" onClick={() => setNow(0)}>
          <RotateCcw />
        </Button>
      </TraceWaterfall>
    </div>
  );
}

// ------------------------------------------------------------------ File Diff
const DIFF_SMALL = `@@ -12,3 +12,5 @@
 export function getToken() {
-  return localStorage.token;
+  const t = cookies.get("session");
+  if (!t) throw new Error("no session");
+  return t;
 }`;

const DIFF_LONG = `@@ -1,26 +1,27 @@
 import { schedule } from "./routines";
 import { notify } from "./notify";

 // Posts the morning standup for one team.
 export async function runStandup(team: Team) {
-  const prs = await github.merged({ since: yesterday() });
+  const prs = await github.merged({ since: lastRun(team) ?? yesterday() });
   const board = await board.snapshot(team.id);
   const summary = await write(prs, board);
   return post(team.channel, summary);
 }

 export function lastRun(team: Team) {
   return runs.latest(team.id)?.finishedAt;
 }

 function yesterday() {
   return Date.now() - 86_400_000;
 }

 function retryDelay(attempt: number) {
   return 2 ** attempt * 1000;
 }

 export const STANDUP_RETRIES = 3;
-export const STANDUP_TIMEOUT = 30;
+export const STANDUP_TIMEOUT = 60; // seconds: GitHub can be slow on Monday mornings, when every team runs at once
+export const STANDUP_SKIP_HOLIDAYS = true;`;

function FileDiffDemo() {
  const [log, setLog] = useState("Nothing decided yet.");
  return (
    <div className="flex flex-col gap-6">
      <Variants cols={3}>
        <Variant label="Default">
          <FileDiff path="src/auth.ts">{DIFF_SMALL}</FileDiff>
        </Variant>
        <Variant label="Plain text (no colouring)">
          <FileDiff path="README.md" newStart={4} oldStart={4}>
            {` ## Setup\n-Run pnpm dev.\n+Run pnpm install, then pnpm dev.\n+The app opens on port 5173.`}
          </FileDiff>
        </Variant>
        <Variant label="Empty">
          <FileDiff path="src/unchanged.ts">{""}</FileDiff>
        </Variant>
      </Variants>
      <Variant label="Accept / reject, folded context, long lines">
        <div className="flex w-full min-w-0 flex-col gap-2">
          <FileDiff path="apps/server/src/agents/standup/run-standup.ts" onAccept={() => setLog("Accepted run-standup.ts")} onReject={() => setLog("Rejected run-standup.ts")}>
            {DIFF_LONG}
          </FileDiff>
          <span className="text-xs text-muted-foreground" role="status">
            {log}
          </span>
        </div>
      </Variant>
    </div>
  );
}

// ------------------------------------------------------------------ Image Generation
function ImageGenerationDemo() {
  const [run, setRun] = useState(0);
  const [progress, setProgress] = useState(35);
  return (
    <div className="flex flex-col gap-6">
      <Stage minHeight={300}>
        <ImageGeneration key={run} src={photo(1015, 1024, 768)} alt="A river valley between steep green hills" />
      </Stage>
      <Replay label="Restart" onClick={() => setRun((r) => r + 1)} />
      <Variants cols={3}>
        <Variant label="Controlled progress">
          <div className="flex w-full flex-col gap-2">
            <ImageGeneration progress={progress} resolution="1024 × 1024" src={photo(1043, 1024, 1024)} alt="A forest road" className="max-w-56" />
            <input type="range" min={0} max={100} value={progress} onChange={(e) => setProgress(Number(e.target.value))} aria-label="Progress" className="w-full max-w-56 accent-current" />
          </div>
        </Variant>
        <Variant label="Portrait, no image yet">
          <ImageGeneration key={`p${run}`} resolution="768 × 1024" duration={12000} className="max-w-44" />
        </Variant>
        <Variant label="Just started">
          <ImageGeneration progress={0} resolution="1536 × 864" className="max-w-56" />
        </Variant>
      </Variants>
    </div>
  );
}

// ------------------------------------------------------------------ Document Agent
function DocumentAgentDemo() {
  const [pinned, setPinned] = useState<string | null>(null);
  const [edit, setEdit] = useState<DocumentEdit | null>(null);
  const [asked, setAsked] = useState<string[]>([]);
  const notion = <ServiceIcon name="notion" size={12} />;
  const linear = <ServiceIcon name="linear" size={12} />;
  const slack = <ServiceIcon name="slack" size={12} />;
  const gmail = <ServiceIcon name="gmail" size={12} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="h-[600px]">
        <DocumentAgent pinned={pinned} onPinnedChange={setPinned} onEdit={setEdit}>
          <DocumentAgentPanel footer={<DocumentAgentComposer onSubmit={(t) => setAsked((a) => [...a, t])} />}>
            <DocumentAgentMessage role="user">Turn the kickoff notes into a plan for the Delegate board rollout.</DocumentAgentMessage>
            <DocumentAgentMessage role="assistant">
              Here's a plan for the Delegate board rollout, drafted from the kickoff notes.
              <DocumentAgentReference passage="goal">1</DocumentAgentReference> It covers the goal and the approach from the roadmap,
              <DocumentAgentReference passage="background">2</DocumentAgentReference> the action items agreed in the launch thread,
              <DocumentAgentReference passage="approach">3</DocumentAgentReference> and the dates from the planning email.
              <DocumentAgentReference passage="dates">4</DocumentAgentReference> Select any part of the document to change it.
            </DocumentAgentMessage>
            {asked.map((a, i) => (
              <DocumentAgentMessage key={i} role="user">
                {a}
              </DocumentAgentMessage>
            ))}
          </DocumentAgentPanel>
          <DocumentAgentDocument>
            <DocumentAgentToolbar title="Delegate board rollout plan" onClose={() => setPinned(null)} />
            <DocumentAgentTitle>Delegate board rollout</DocumentAgentTitle>
            <DocumentAgentSection title="Goal">
              <p>
                <DocumentAgentPassage id="goal">Get every team that runs agents onto the Delegate board by the end of the quarter, and halve the time from a request to an agent picking it up.</DocumentAgentPassage>
                <DocumentAgentSource passage="goal" icon={notion}>
                  Kickoff notes
                </DocumentAgentSource>
                <DocumentAgentSource passage="goal" icon={linear}>
                  Q4 roadmap
                </DocumentAgentSource>
              </p>
            </DocumentAgentSection>
            <DocumentAgentSection title="Background">
              <p>
                <DocumentAgentPassage id="background">Today requests arrive in four places: DMs, the team channel, issues and email. Agents only see the ones someone forwards, so work waits on whoever is online.</DocumentAgentPassage>
                <DocumentAgentSource passage="background" icon={linear}>
                  Q4 roadmap
                </DocumentAgentSource>
              </p>
              <p>Teams that already use the board report fewer dropped requests and a shorter queue on Monday mornings.</p>
            </DocumentAgentSection>
            <DocumentAgentSection title="Approach">
              <p>
                <DocumentAgentPassage id="approach">Start with two teams, move their open requests onto the board in one sitting, and let agents claim cards from their queue chips. Everyone else joins once the first two have run a full week without forwarding.</DocumentAgentPassage>
                <DocumentAgentSource passage="approach" icon={slack}>
                  #launch thread
                </DocumentAgentSource>
              </p>
            </DocumentAgentSection>
            <DocumentAgentSection title="Dates">
              <p>
                <DocumentAgentPassage id="dates">Pilot from 3 November, review on 14 November, everyone on the board by 1 December.</DocumentAgentPassage>
                <DocumentAgentSource passage="dates" icon={gmail}>
                  Planning email
                </DocumentAgentSource>
              </p>
            </DocumentAgentSection>
          </DocumentAgentDocument>
        </DocumentAgent>
      </div>
      <p className="text-xs text-muted-foreground" role="status">
        Pinned: {pinned ?? "none"}
        {edit && (
          <>
            {" "}
            · Last edit: “{edit.instruction}” on “{edit.text.length > 48 ? `${edit.text.slice(0, 48)}…` : edit.text}”
          </>
        )}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ Streaming Text
const ST_SOURCES: Record<string, CitationSource[]> = {
  backoff: [
    { title: "Exponential backoff and jitter", url: "https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/", site: "AWS", snippet: "Why spreading retries out over time, with a little randomness, keeps clients from retrying in lockstep." },
    { title: "429 Too Many Requests", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Status/429", site: "MDN", snippet: "The status a server sends when a client has made too many requests in a window of time." },
  ],
  github: [
    { title: "Rate limits for the REST API", url: "https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api", site: "GitHub", icon: <ServiceIcon name="github" size={10} />, snippet: "How many requests an app may make per hour, and the headers that say when the window resets." },
  ],
};
const ST_TEXT = `## Why the agent waits before it retries

When a tool call fails, the agent backs off instead of trying again at once: two seconds, then four, then eight. [^backoff]

Most failures are rate limits, and they clear on their own within a minute. Retrying straight away only spends the next request in the same window, so the run waits and keeps its place in the queue. [^github]

- **Capped:** after five tries it stops and asks you what to do.
- **Visible:** each wait shows on the trace as a hatched bar.
- **Per tool:** a slow Slack call never holds up a GitHub one.

\`\`\`ts
retry: { tries: 5, backoff: "2s" }
\`\`\`

You can change the cap per agent in its settings, or turn retries off for tools that aren't safe to repeat.`;
const ST_SPEEDS = ["44ms", "28ms", "16ms", "10ms"] as const;

function StreamingDemo() {
  const [speed, setSpeed] = useState<(typeof ST_SPEEDS)[number]>("28ms");
  const [run, setRun] = useState(0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={speed} options={ST_SPEEDS} onChange={(s) => (setSpeed(s), setRun((r) => r + 1))} className="max-w-full" />
        <span className="text-xs text-muted-foreground">per word</span>
        <Replay onClick={() => setRun((r) => r + 1)} />
      </div>
      <Stage className="items-start">
        <div className="w-full max-w-[34rem]">
          <StreamingText key={run} wordMs={Number.parseInt(speed)} sources={ST_SOURCES}>
            {ST_TEXT}
          </StreamingText>
        </div>
      </Stage>
      <Variants>
        <Variant label="Still streaming, waiting for tokens">
          <StreamingText streaming>{""}</StreamingText>
        </Variant>
        <Variant label="Plain paragraph, no label">
          <StreamingText key={`p${run}`} label={false} wordMs={44}>
            {"A short reply with no headings or sources, arriving at the slowest speed so each word's tint is easy to see."}
          </StreamingText>
        </Variant>
      </Variants>
    </div>
  );
}

// ------------------------------------------------------------------ Inline Citations
const CABLE: CitationSource[] = [
  { title: "Transatlantic telegraph cable", url: "https://en.wikipedia.org/wiki/Transatlantic_telegraph_cable", site: "Wikipedia", snippet: "The first cable carried messages in August 1858 but worked for only a few weeks before it failed." },
];
const GREAT_EASTERN: CitationSource[] = [
  { title: "SS Great Eastern", url: "https://www.britannica.com/topic/Great-Eastern", site: "Britannica", snippet: "The iron steamship, by far the largest of its day, laid the lasting Atlantic cable in 1866." },
  { title: "The cable that connected two continents", url: "https://www.smithsonianmag.com/history/cable", site: "Smithsonian", snippet: "After the failures of 1858 and 1865, the 1866 expedition landed a cable that kept working." },
  { title: "Atlantic cable history", url: "https://atlantic-cable.com/", site: "atlantic-cable.com", snippet: "Logs, maps and photographs from every Atlantic cable expedition." },
];
const REPO: CitationSource[] = [
  { title: "shipwith/agents: routines", url: "https://github.com/shipwith/agents", site: "GitHub", icon: <ServiceIcon name="github" size={10} />, snippet: "Where routines live and how they're scheduled." },
];
const LONG_SITE: CitationSource[] = [
  { title: "A source whose site name runs on for a while", url: "https://www.the-very-long-name-of-a-local-historical-society.org/archive", snippet: "Long names truncate on the chip and wrap in the card." },
];

function Cite({ children }: { children: ReactNode }) {
  return <p className="text-[15px] leading-relaxed text-foreground-2">{children}</p>;
}

function CitationsDemo() {
  return (
    <div className="flex flex-col gap-6">
      <Stage minHeight={200}>
        <div className="w-full max-w-[32rem] space-y-3">
          <Cite>
            The first transatlantic telegraph cable carried its first message in August 1858, and went quiet within a month.
            <InlineCitations sources={CABLE} />
          </Cite>
          <Cite>
            A lasting link came in 1866, laid by the Great Eastern, then the largest ship afloat.
            <InlineCitations sources={GREAT_EASTERN} />
          </Cite>
        </div>
      </Stage>
      <Variants>
        <Variant label="Custom mark">
          <Cite>
            Routines are defined beside the agent that runs them.
            <InlineCitations sources={REPO} />
          </Cite>
        </Variant>
        <Variant label="Long site name">
          <Cite>
            Some sources have long names.
            <InlineCitations sources={LONG_SITE} />
          </Cite>
        </Variant>
      </Variants>
    </div>
  );
}

export const demos: KobraDemo[] = [
  {
    slug: "reasoning-steps",
    name: "Reasoning Steps",
    category: "Agents",
    description: "A model working before it answers.",
    differences:
      "Our own dot-grid mark and shimmer (from the ink). Sources pop in on a schedule spread across the stages; the settled disclosure opens onto a ticked-off list of stages, the sources and the reasoning. Pauses offscreen.",
    render: () => <ReasoningDemo />,
  },
  {
    slug: "chat-history",
    name: "Chat History",
    category: "Agents",
    description: "A chat whose button gathers everything you asked into one column over the blurred transcript.",
    differences:
      "Your messages are ink pills (our chat), not grey. The composer here is a simple stand-in; the full Chat Input is its own component. The jumped-to message glows briefly; arrows, Home and End move through the column.",
    render: () => <ChatHistoryDemo />,
  },
  {
    slug: "trace-waterfall",
    name: "Trace Waterfall",
    category: "Agents",
    description: "A live trace of an agent run, its spans unfolding on one timeline.",
    differences:
      "Bars are coloured by kind (chart tokens), not by agent; an agent's bar is solid while it works itself and hatched while it waits on its children. Radix Popover instead of Base UI. Playback speed and restart are footer children of the component. ⌘F only takes over while the pointer or focus is in the trace. Separate from our older components/TraceWaterfall.tsx.",
    render: () => <TraceDemo />,
  },
  {
    slug: "file-diff",
    name: "File Diff",
    category: "Agents",
    description: "Changes an agent proposes to a file.",
    differences:
      "Takes the diff as text (+/−/space prefixes and @@ headers). Our own small TS/JS tokenizer colours keywords, strings, numbers, calls, types and comments with chart tokens; unchanged lines stay muted. Adds folding of long unchanged runs and optional Accept / Reject with Undo.",
    render: () => <FileDiffDemo />,
  },
  {
    slug: "image-generation",
    name: "Image Generation",
    category: "Agents",
    description: "A canvas forming while an image is generated.",
    differences:
      "Clouds bloom from the top-left and bottom-right corners (three dot sizes) and breathe; adds `src`, `alt`, `duration` and `onDone` so the finished image fades in through the dots. Without `src` the dots stay.",
    render: () => <ImageGenerationDemo />,
  },
  {
    slug: "document-agent",
    name: "Document Agent",
    category: "Agents",
    description: "An agent’s draft beside its chat, each claim chipped with its source.",
    differences:
      "Eleven parts of our own naming. Passages light up in an amber wash; pinning scrolls the paper. The edit bar quotes nothing back but reports the selected text, the instruction and the passage. Phones get Chat / Document tabs; expand hides the chat on wider screens. Download saves the text as Markdown.",
    render: () => <DocumentAgentDemo />,
  },
  {
    slug: "streaming-text",
    name: "Streaming Text",
    category: "Agents",
    description: "A reply arriving a token at a time.",
    differences:
      "Takes a small Markdown subset as its string (## headings, - lists, **bold**, `code`, ``` blocks, [^key] citations from `sources`). The tail tint runs chart-4 to chart-7. When it finishes, the label settles to “Answered”. Adds `streaming`, `label` and `onDone`.",
    render: () => <StreamingDemo />,
  },
  {
    slug: "inline-citations",
    name: "Inline Citations",
    category: "Agents",
    description: "Sources cited inside a reply.",
    differences:
      "Favicons are monogram tiles (or a mark passed as `icon`), never fetched from a favicon service. The card shows one source at a time with prev / next and a 1/3 counter. Radix Popover: hover and keyboard focus preview it, Enter or a tap moves focus into it.",
    render: () => <CitationsDemo />,
  },
];
