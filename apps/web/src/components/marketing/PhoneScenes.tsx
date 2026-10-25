// "Talk, delegate, approve." Three iPhones on the landing page, each looping a scripted scene built
// from the real app components (the migration card, the Delegate board's cards and chips, the email
// draft card), so the marketing page can't drift from the product. Loops run only while a phone is
// on screen; with reduced motion each phone shows its finished frame.
import type { MigrationColumn, MigrationTable, MigrationView, Task } from "@shipwith/core";
import { motion, AnimatePresence } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MessageCircle, ShieldCheck, SquareKanban, type IconComponent } from "@/components/icons";
import { ModelMark } from "@/components/Brand";
import { CardBody, cardClass, Spinner } from "@/components/DelegateBoard";
import { EmailDraft } from "@/components/ui/email-draft-clean";
import { Iphone } from "@/components/ui/iphone";
import { MigrationCard, SupabaseMark, SupabaseStatusLine } from "@/components/MigrationCard";
import { Avatar } from "../ui";
import { cn } from "@/lib/utils";

const SCREEN_W = 393;
const SCREEN_H = 852;

// ---------------------------------------------------------------- plumbing

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Steps through `durations` (ms) on a loop while `active`; returns the step and a loop counter. */
function useTimeline(durations: number[], active: boolean): { step: number; loop: number } {
  const still = reducedMotion();
  const [state, setState] = useState({ step: still ? durations.length - 1 : 0, loop: 0 });
  useEffect(() => {
    if (!active || still) return;
    const t = setTimeout(
      () => setState((s) => (s.step + 1 >= durations.length ? { step: 0, loop: s.loop + 1 } : { step: s.step + 1, loop: s.loop })),
      durations[state.step],
    );
    return () => clearTimeout(t);
  }, [active, still, state, durations]);
  return state;
}

/** True while at least a third of the element is on screen. */
function useOnScreen<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, on];
}

/** A 393×852 screen scaled to whatever width the phone frame has. */
function Screen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / SCREEN_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="size-full overflow-hidden bg-background" aria-hidden>
      <div className="origin-top-left" style={{ width: SCREEN_W, height: SCREEN_H, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

function StatusBar() {
  return (
    <div className="flex h-[54px] items-end justify-between px-8 pb-2 text-[15px] font-semibold text-foreground">
      <span>9:41</span>
      <span className="flex items-center gap-1.5">
        <span className="flex items-end gap-[2px]">
          {[5, 7, 9, 11].map((h) => (
            <span key={h} className="w-[3px] rounded-xs bg-foreground" style={{ height: h }} />
          ))}
        </span>
        <span className="ml-1 h-[11px] w-[22px] rounded-sm border border-foreground/50 p-[1.5px]">
          <span className="block h-full w-3/4 rounded-[1px] bg-foreground" />
        </span>
      </span>
    </div>
  );
}

function AppHeader({ title, sub, emoji }: { title: string; sub: string; emoji: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 pb-3">
      <Avatar emoji={emoji} size={34} />
      <div className="min-w-0">
        <div className="text-[16px] font-semibold">{title}</div>
        <div className="text-[13px] text-muted-foreground">{sub}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 1. Talk: @Supabase → live migration

const ids = ["8c1f02ab", "3e9d71c4", "d3c1b7e5", "9a4f2c18", "5e8b0d36"];
const W = { acme: "w-acme", globex: "w-globex", initech: "w-initech" };
const col = (name: string, type: string, extra: Partial<MigrationColumn> = {}): MigrationColumn => ({ name, type, pk: false, fk: null, touched: false, indexed: false, ...extra });
const wsLabels = { [W.acme]: "acme", [W.globex]: "globex", [W.initech]: "initech" };
const fkCol = (indexed = false) => col("workspace_id", "uuid", { fk: { table: "workspaces", column: "id" }, touched: true, indexed });

function table(name: string, columns: MigrationColumn[], rows: Record<string, unknown>[], status: MigrationTable["status"], extra: Partial<MigrationTable> = {}): MigrationTable {
  return { name, status, created: false, columns, rows, labels: { workspace_id: wsLabels }, rowCount: rows.length, summary: null, ...extra };
}

const people = ["Ava Chen", "Liam Patel", "Noah Kim", "Mia Rossi", "Leo Novak"];
const orgs = [W.acme, W.globex, W.initech, W.acme, W.globex];
const bodies = ["Moving standup to 10", "Pushed the new header", "Who owns the logo files?", "Invoices look right now", "Let's ship it Friday"];

/** The migration from the design video, as the snapshots the live card receives. */
function migrationSnapshots(start: number): MigrationView[] {
  const pk = col("id", "uuid", { pk: true });
  const wsT = (status: MigrationTable["status"], n: number) =>
    table("workspaces", [pk, col("name", "text"), col("created_at", "timestamptz")], ["acme", "globex", "initech"].slice(0, n).map((w, i) => ({ id: Object.values(W)[i], name: w, created_at: "2026-10-20T09:14:00Z" })), status, { created: true, summary: status === "done" ? "New table, one per organisation" : null });
  const usersT = (status: MigrationTable["status"], filled: boolean) =>
    table("users", [pk, col("name", "text"), col("email", "text"), fkCol()], people.map((p, i) => ({ id: ids[i], name: p, email: `${p.split(" ")[0].toLowerCase()}@${["acme", "globex", "initech"][i % 3]}.io`, workspace_id: filled ? orgs[i] : null })), status, { summary: status === "done" ? "1,284 users, each in their workspace" : null });
  const msgT = (status: MigrationTable["status"], filled: boolean) =>
    table("messages", [pk, col("body", "text"), fkCol(true)], bodies.map((b, i) => ({ id: ids[4 - i], body: b, workspace_id: filled ? orgs[(i + 1) % 5] : null })), status, { summary: status === "done" ? "48,213 messages moved in, and indexed" : null });
  const steps = [
    { sql: "create table workspaces (id uuid primary key, name text, created_at timestamptz)", kind: "Schema" as const, table: "workspaces" },
    { sql: "insert into workspaces (name) select distinct org from users", kind: "Data" as const, table: "workspaces" },
    { sql: "alter table users add column workspace_id uuid references workspaces", kind: "Schema" as const, table: "users" },
    { sql: "update users set workspace_id = w.id from workspaces w where w.name = users.org", kind: "Data" as const, table: "users" },
    { sql: "alter table messages add column workspace_id uuid references workspaces", kind: "Schema" as const, table: "messages" },
    { sql: "update messages m set workspace_id = p.workspace_id from projects p where p.id = m.project_id", kind: "Data" as const, table: "messages" },
  ];
  const view = (current: number | null, tables: MigrationTable[], status: MigrationView["status"] = "running"): MigrationView => ({
    name: "add_workspaces",
    project: { ref: "acmeprod", name: "acme-prod" },
    status,
    startedAt: start,
    finishedAt: status === "applied" ? start + 9900 : null,
    error: null,
    tables,
    steps: steps.map((s, i) => ({ index: i, sql: s.sql, kind: s.kind, table: s.table, status: current === null ? "done" : i < current ? "done" : i === current ? "running" : "pending", ms: null })),
    current,
    dashboardUrl: "#",
  });
  const pending = (n: string) => table(n, [], [], "pending");
  return [
    view(0, [wsT("running", 0), pending("users"), pending("messages")]),
    view(1, [wsT("running", 0), pending("users"), pending("messages")]),
    view(2, [wsT("done", 3), usersT("running", false), pending("messages")]),
    view(3, [wsT("done", 3), usersT("running", false), pending("messages")]),
    view(4, [wsT("done", 3), usersT("done", true), msgT("running", false)]),
    view(5, [wsT("done", 3), usersT("done", true), msgT("running", false)]),
    view(null, [wsT("done", 3), usersT("done", true), msgT("done", true)], "applied"),
  ];
}

const TALK = [1900, 1100, 1300, 900, 1100, 900, 1300, 900, 1300, 2600];
const PROMPT = "Can we run this migration on @Supabase";

function TalkScene({ active }: { active: boolean }) {
  const { step, loop } = useTimeline(TALK, active);
  // The card's clock starts when it appears in this loop, not when the page loaded.
  const showing = step >= 3;
  const snaps = useMemo(() => migrationSnapshots(Date.now()), [loop, showing]); // eslint-disable-line react-hooks/exhaustive-deps
  // Typing: the prompt types out during step 0.
  const [typed, setTyped] = useState(reducedMotion() ? PROMPT.length : 0);
  useEffect(() => {
    if (step !== 0 || !active) return;
    setTyped(0);
    const t = setInterval(() => setTyped((n) => Math.min(PROMPT.length, n + 1)), 1500 / PROMPT.length);
    return () => clearInterval(t);
  }, [step, loop, active]);
  const sent = step >= 1;
  const snapshot = showing ? snaps[Math.min(step - 3, snaps.length - 1)] : null;
  const text = PROMPT.slice(0, typed);
  const mention = text.lastIndexOf("@");
  return (
    <Screen>
      <StatusBar />
      <AppHeader title="Builder" sub="acme-webapp · Sonnet 4.5" emoji="🦉" />
      <div className="flex h-[calc(100%-54px-58px-88px)] flex-col justify-end gap-4 overflow-hidden px-4 pt-4 pb-2">
        {sent && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
            <div className="bubble-me px-4 py-2.5 text-[15px]">
              Can we run this migration on <span className="rounded-sm bg-success-subtle px-1.5 font-medium text-success">Supabase</span>
            </div>
          </motion.div>
        )}
        {sent && <SupabaseStatusLine status={step >= 2 ? { kind: "supabase-status", project: { ref: "acmeprod", name: "acme-prod" }, ok: true, text: "Dry-ran it on acme-prod" } : null} pending={step >= 2 ? null : "Dry-running it on acme-prod"} />}
        {step >= 2 && (
          <motion.p initial={{ opacity: 0, filter: "blur(6px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ duration: 0.5 }} className="text-[15px] leading-[1.45]">
            It's safe to run, so I'm applying it to <b>acme-prod</b> now, one table at a time:
          </motion.p>
        )}
        {snapshot && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <MigrationCard key={loop} view={snapshot} live compact />
          </motion.div>
        )}
      </div>
      <div className="absolute inset-x-3 bottom-8 rounded-2xl bg-popover px-4 py-3 text-[15px] shadow-flyout">
        {!sent && typed > 0 ? (
          <span>
            {mention >= 0 ? text.slice(0, mention) : text}
            {mention >= 0 && <span className="text-brand">{text.slice(mention)}</span>}
            <span className="ml-px inline-block h-[17px] w-px translate-y-[3px] animate-pulse bg-foreground" />
          </span>
        ) : (
          <span className="text-tertiary">Ask anything, or type @ for connectors</span>
        )}
        {!sent && mention >= 0 && (
          <div className="absolute -top-[66px] left-0 flex w-[230px] items-start gap-2.5 rounded-xl bg-popover px-3 py-2 shadow-flyout">
            <SupabaseMark size={17} />
            <span>
              <span className="block text-[14px] font-medium">Supabase</span>
              <span className="block text-[12px] text-muted-foreground">Databases, auth and storage</span>
            </span>
          </div>
        )}
      </div>
    </Screen>
  );
}

// ---------------------------------------------------------------- 2. Delegate: drag a task onto an agent

const task = (id: string, title: string, services: string[], estimateMin: number): Task => ({
  id, projectId: "p", title, body: "", services, estimateMin, estimating: false, status: "unassigned", botId: null, position: 0, runId: null, cost: null, summary: null, createdBy: "user", createdAt: 0, startedAt: null, finishedAt: null,
});
const TASKS = [task("t1", "Fix flaky checkout test", ["github"], 20), task("t2", "Summarize churn calls", ["slack", "notion"], 15), task("t3", "Update pricing page", ["figma"], 10)];
const AGENTS = [
  { id: "a1", name: "Researcher", model: "anthropic/claude-opus-4.5", label: "Opus 4.5", rate: "$0.08/min", busy: "Busy until 13:31", chip: "Competitor scan" },
  { id: "a2", name: "Writer", model: "anthropic/claude-sonnet-4.5", label: "Sonnet 4.5", rate: "$0.03/min", busy: null, chip: null },
  { id: "a3", name: "Coder", model: "openai/gpt-5.1", label: "GPT-5.1", rate: "$0.06/min", busy: "Busy until 13:35", chip: "Refactor auth" },
];
const DELEGATE = [1600, 700, 1100, 2400, 1200];

function DelegateScene({ active }: { active: boolean }) {
  const { step } = useTimeline(DELEGATE, active);
  const box = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const c = cardRef.current?.getBoundingClientRect();
    const t = targetRef.current?.getBoundingClientRect();
    const b = box.current?.getBoundingClientRect();
    if (!c || !t || !b) return;
    // Screen is scaled: convert screen pixels back to the 393px design space.
    const k = SCREEN_W / b.width;
    setOffset({ x: (t.left - c.left) * k + 40, y: (t.top - c.top) * k + 6 });
  }, [step]);
  const lifted = step === 1 || step === 2;
  const over = step === 2;
  const dropped = step >= 3;
  return (
    <Screen>
      <StatusBar />
      <div ref={box} className="relative px-4">
        <div className="flex items-center gap-2 pb-3">
          <span className="text-[17px] font-semibold">Delegate</span>
          <span className="text-[13px] text-muted-foreground">acme-webapp</span>
          <span className="ml-auto text-[13px] text-muted-foreground">Auto</span>
          <span className="h-[20px] w-[36px] rounded-full bg-muted p-[2px]">
            <span className="block h-4 w-4 rounded-full bg-background shadow-card" />
          </span>
        </div>
        <div className="rounded-xl bg-card p-2">
          <div className="px-1.5 pb-2 text-[13px] text-muted-foreground">Unassigned · {dropped ? 2 : 3}</div>
          <div className="flex flex-col gap-1.5">
            {TASKS.map((t, i) =>
              i === 0 && dropped ? null : (
                <motion.div
                  key={t.id}
                  layout
                  ref={i === 0 ? cardRef : undefined}
                  animate={i === 0 && lifted ? { x: over ? offset.x : 0, y: over ? offset.y : -4, rotate: 2, scale: over ? 0.82 : 1.03 } : { x: 0, y: 0, rotate: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 260, damping: 26 }}
                  className={cn(cardClass, "relative", i === 0 && lifted && "z-10 shadow-flyout")}
                >
                  <CardBody task={t} />
                </motion.div>
              ),
            )}
          </div>
        </div>
        <div className="flex items-center justify-between px-1 pt-4 pb-2 text-[13px] text-muted-foreground">
          <span>Agents</span>
          <span className="tabular-nums">{dropped ? "$3.36" : "$2.76"} in queues</span>
        </div>
        <div className="flex flex-col gap-1">
          {AGENTS.map((a) => {
            const target = a.id === "a2";
            const hot = target && over;
            const writerBusy = target && dropped;
            return (
              <div key={a.id} ref={target ? targetRef : undefined} className={cn("flex gap-3 rounded-xl px-2 py-2.5 transition-colors", hot && "bg-running-subtle ring-1 ring-running/40", lifted && !hot && "ring-1 ring-border")}>
                <ModelMark model={a.model} emoji="🤖" size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-medium">{a.name}</span>
                    <span className="ml-auto text-[12.5px]">
                      {hot ? (
                        <span className="font-medium text-running tabular-nums">+$0.60 · +20m until 13:33</span>
                      ) : a.busy || writerBusy ? (
                        <span className="rounded-sm bg-muted px-1.5 py-0.5 font-medium text-foreground-2">{writerBusy ? "Busy until 13:33" : a.busy}</span>
                      ) : (
                        <span className="rounded-sm bg-success-subtle px-1.5 py-0.5 font-medium text-success">Free</span>
                      )}
                    </span>
                  </div>
                  <div className="text-[13px]">
                    <span className="text-muted-foreground">{a.label}</span> <span className="text-tertiary">{a.rate}</span>
                  </div>
                  <AnimatePresence>
                    {(a.chip || writerBusy) && (
                      <motion.span initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-running-subtle px-2 py-1 text-[13px] font-medium text-running">
                        <Spinner /> {writerBusy ? "Fix flaky checkout test" : a.chip}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Screen>
  );
}

// ---------------------------------------------------------------- 3. Approve: a notification → the email card → sent

const APPROVE = [1900, 1600, 1500, 2600];

function ApproveScene({ active }: { active: boolean }) {
  const { step, loop } = useTimeline(APPROVE, active);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Press "Approve & send" on the card, as you would.
    if (step === 2) host.current?.querySelector<HTMLButtonElement>(".ui-edc__primary")?.click();
  }, [step]);
  return (
    <Screen>
      <StatusBar />
      <AnimatePresence mode="wait">
        {step === 0 ? (
          <motion.div key="lock" exit={{ opacity: 0 }} className="flex h-[calc(100%-54px)] flex-col items-center px-4 pt-10">
            <div className="text-[64px] leading-none font-medium tracking-tight">9:41</div>
            <div className="mt-2 text-[15px] text-muted-foreground">Tuesday, 21 October</div>
            <motion.div initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3, type: "spring", stiffness: 260, damping: 24 }} className="mt-10 flex w-full gap-3 rounded-2xl bg-popover p-3 shadow-flyout">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ShieldCheck size={18} weight="fill" />
              </span>
              <span className="min-w-0">
                <span className="flex justify-between text-[12px] text-muted-foreground uppercase">
                  <span>shipwith</span>
                  <span>now</span>
                </span>
                <span className="block text-[15px] font-medium">Engineer wants to send an email</span>
                <span className="block truncate text-[14px] text-muted-foreground">To Jonas · Your renewal quote</span>
              </span>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div key="chat" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }}>
            <AppHeader title="Engineer" sub="Needs your approval" emoji="🦖" />
            <div ref={host} className="space-y-3 px-4 pt-4">
              <p className="text-[15px] leading-[1.45]">I drafted the renewal reminder for Northwind. Send it?</p>
              <EmailDraft
                key={loop}
                reference="Gmail"
                status={step >= 3 ? "Sent" : "Needs your approval"}
                account="Your renewal quote"
                amount=""
                agent="Engineer"
                contacts={[{ name: "Jonas Weber", email: "jonas@northwind.io" }]}
                attachment="Renewal-quote.pdf"
                tones={[{ id: "a", label: "As written", body: () => "Hi Jonas, your Growth plan renews on October 9 for $8,900 a year. The quote is attached if you'd like to change seats." }]}
                link={null}
                editable={false}
                undoable={false}
                sendLabel="Approve & send"
                discardLabel="Don't send"
                onSend={() => new Promise((r) => setTimeout(r, 900))}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Screen>
  );
}

// ---------------------------------------------------------------- the section

function Phone({ children, icon: Icon, label, tone, sub }: { children: (active: boolean) => ReactNode; icon: IconComponent; label: string; tone: string; sub: string }) {
  const [ref, on] = useOnScreen<HTMLDivElement>();
  return (
    <div ref={ref} className="flex w-[78vw] max-w-[320px] shrink-0 snap-center flex-col items-center md:w-auto md:max-w-none md:shrink">
      <div className="w-full rounded-3xl bg-card px-6 py-8 md:px-8">
        <div className="mx-auto w-full max-w-[280px]">
          <Iphone>{children(on)}</Iphone>
        </div>
      </div>
      <div className={cn("mt-5 flex items-center gap-2 text-[19px] font-medium", tone)}>
        <Icon size={22} weight="fill" /> {label}
      </div>
      <p className="mt-1 max-w-[28ch] text-center text-[14px] text-muted-foreground">{sub}</p>
    </div>
  );
}

export function PhoneScenes() {
  return (
    <div className="-mx-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-6 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0">
      <Phone icon={MessageCircle} label="Talk" tone="text-brand" sub="Ask in plain words. @mention a connector, watch the work happen.">
        {(on) => <TalkScene active={on} />}
      </Phone>
      <Phone icon={SquareKanban} label="Delegate" tone="text-success" sub="Drag tasks onto agents. They work their queues one at a time.">
        {(on) => <DelegateScene active={on} />}
      </Phone>
      <Phone icon={ShieldCheck} label="Approve" tone="text-muted-foreground" sub="Anything sensitive waits for you, wherever you are.">
        {(on) => <ApproveScene active={on} />}
      </Phone>
    </div>
  );
}
