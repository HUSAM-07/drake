import { ArrowRight, Bell, Bot, Brain, Check, Clock, Copy, Cpu, MessageCircle, Repeat, ShieldCheck, Terminal, Users, Webhook, Wrench, X, Zap } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { getToken } from "../lib/api";
import { GithubIcon, Logo, SlackIcon } from "../components/ui";

function InstallPill() {
  const [copied, setCopied] = useState(false);
  const cmd = "npm i -g drake-cli";
  return (
    <button
      onClick={() => navigator.clipboard?.writeText(cmd).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
      className="group inline-flex h-11 items-center gap-3 rounded-full border border-line-2 bg-surface px-4 font-mono text-[13px] text-text-2 transition-colors hover:text-text"
    >
      <span className="text-muted">$</span> {cmd}
      {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} className="text-muted group-hover:text-text" />}
    </button>
  );
}

function Pill({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full border border-line-2 bg-surface/60 px-3 py-1 text-[12px] text-text-2 backdrop-blur">{children}</span>;
}

// A static, faithful miniature of the real app UI.
function ProductShot() {
  return (
    <div className="panel relative overflow-hidden rounded-[22px] text-left" style={{ boxShadow: "0 40px 120px -40px rgb(0 0 0 / .65), 0 0 0 1px var(--line)" }}>
      <div className="flex h-9 items-center gap-1.5 border-b border-line bg-bg-2 px-4">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <span className="mx-auto font-mono text-[11px] text-muted">drake.app/app/bot/primary</span>
      </div>
      <div className="grid grid-cols-[200px_1fr] max-sm:grid-cols-1">
        <div className="space-y-1 border-r border-line bg-bg-2 p-3 max-sm:hidden">
          <div className="mb-3 flex items-center gap-2 px-1 text-[13px] font-semibold"><Logo size={18} /> Drake</div>
          {[
            ["🐉", "Primary", "Briefing sent", "#f97316", "", true],
            ["🦉", "Researcher", "Using web_fetch…", "#a855f7", "working", false],
            ["🦖", "Engineer", "Waiting for you", "#22c55e", "waiting", false],
            ["🐝", "Inbox Triage", "Nothing urgent", "#eab308", "", false],
          ].map(([e, n, s, c, st, active]) => (
            <div key={n as string} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${active ? "bg-surface-3" : ""}`}>
              <span className="relative flex h-6 w-6 items-center justify-center rounded-[30%] text-[13px]" style={{ background: `color-mix(in oklab, ${c} 18%, transparent)` }}>
                {e}
                {st && <span className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full border border-bg-2" style={{ background: st === "working" ? "var(--accent)" : "var(--warn)" }} />}
              </span>
              <span className="min-w-0">
                <span className="block text-[12px] font-medium">{n}</span>
                <span className="block truncate text-[10.5px] text-muted">{s}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="flex min-h-[380px] flex-col">
          <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-[30%] bg-[#f97316]/20 text-[13px]">🐉</span>
            <span className="text-[13px] font-semibold">Primary</span>
            <span className="text-[11px] text-muted">· Idle</span>
          </div>
          <div className="flex-1 space-y-3.5 p-4 text-[12.5px]">
            <div className="flex items-center gap-2 text-[11px] text-muted"><Clock size={11} /> <span className="font-medium text-text-2">Routine fired</span> Morning briefing · 8:00</div>
            <div className="pl-8 text-[11px] text-muted">
              <div className="flex items-center gap-2"><Wrench size={11} /> <span className="font-medium text-text-2">Read a web page</span> <span className="font-mono">news.ycombinator.com</span></div>
              <div className="mt-1 flex items-center gap-2"><Wrench size={11} /> <span className="font-medium text-text-2">Delegated to a sub-agent</span> <span className="font-mono">summarise 3 threads</span></div>
            </div>
            <div className="flex gap-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[30%] bg-[#f97316]/20 text-[13px]">🐉</span>
              <div>
                <div className="mb-0.5 flex items-center gap-1.5 text-[11px]"><span className="font-semibold">Primary</span><span className="rounded-full px-1.5 text-[9.5px]" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>sent to you</span></div>
                <p className="text-text-2">Good morning. 3 things: your 10:00 moved to 10:30, the deploy from last night is green, and the Q3 doc has 4 new comments needing you.</p>
              </div>
            </div>
            <div className="flex justify-end"><div className="rounded-2xl rounded-br-md bg-surface-3 px-3 py-2">Ship the fix to staging</div></div>
            <div className="overflow-hidden rounded-xl border" style={{ borderColor: "color-mix(in oklab, var(--warn) 35%, var(--line))", background: "color-mix(in oklab, var(--warn) 5%, var(--surface))" }}>
              <div className="p-3">
                <div className="text-[11.5px] font-semibold">Approval needed <span className="ml-1 rounded-full border border-line px-1.5 font-mono text-[10px] font-normal">shell</span></div>
                <div className="mt-1.5 rounded-md border border-line bg-bg-2 px-2 py-1 font-mono text-[10.5px] text-text-2">wrangler deploy --env staging</div>
                <div className="mt-1.5 text-[10.5px] text-muted"><span className="font-medium text-text-2">Auto Review:</span> externally visible deploy</div>
              </div>
              <div className="flex justify-end gap-1.5 border-t border-line px-3 py-1.5">
                <span className="rounded-md px-2 py-0.5 text-[10.5px] text-muted">Reject</span>
                <span className="rounded-md bg-text px-2 py-0.5 text-[10.5px] text-bg">Approve</span>
              </div>
            </div>
          </div>
          <div className="m-3 mt-0 rounded-2xl border border-line bg-surface-2 px-3 py-2 text-[12px] text-muted">Message Primary</div>
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  { n: "01", title: "Something wakes it", icon: <Bell size={16} />, body: "A message from you, a routine on its schedule, a webhook, or a teammate bot. Every wake lands in the bot's inbox." },
  { n: "02", title: "The router decides", icon: <Repeat size={16} />, body: "Duplicates are dropped, humans jump the queue, bursts merge into one turn. Background noise hits a cheap model first, so idle bots cost almost nothing." },
  { n: "03", title: "It works, durably", icon: <Cpu size={16} />, body: "Each turn is a durable workflow on Temporal or Cloudflare Workflows. It survives crashes and deploys, and can wait hours for your approval." },
  { n: "04", title: "It reaches you, once", icon: <MessageCircle size={16} />, body: "Background work stays quiet. When there's something worth your time, one send_to_user lands on the web, in your terminal, Telegram or Slack." },
];

function Bento({ className = "", title, body, icon, children }: { className?: string; title: string; body: string; icon: ReactNode; children?: ReactNode }) {
  return (
    <div className={`panel flex flex-col overflow-hidden p-6 ${className}`}>
      <div className="flex items-center gap-2 text-accent">{icon}</div>
      <h3 className="mt-4 text-[17px] font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{body}</p>
      {children && <div className="mt-5 flex-1">{children}</div>}
    </div>
  );
}

export function Landing() {
  const authed = !!getToken();
  return (
    <div className="min-h-full overflow-x-hidden">
      {/* nav */}
      <nav className="sticky top-0 z-40 border-b border-line bg-bg/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <Logo size={26} />
            <span className="text-[16px] font-semibold tracking-tight">Drake</span>
          </Link>
          <div className="hidden items-center gap-6 text-[13.5px] text-muted md:flex">
            <a href="#how" className="hover:text-text">How it works</a>
            <a href="#features" className="hover:text-text">Features</a>
            <a href="#surfaces" className="hover:text-text">Surfaces</a>
            <a href="#architecture" className="hover:text-text">Architecture</a>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {authed ? (
              <Link to="/app" className="btn btn-primary">Open app <ArrowRight size={15} /></Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost max-sm:hidden">Log in</Link>
                <Link to="/signup" className="btn btn-primary">Get started</Link>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* hero */}
      <header className="relative">
        <div className="pointer-events-none absolute inset-0 -z-10" style={{ background: "radial-gradient(50% 45% at 50% 0%, var(--accent-soft), transparent 70%)" }} />
        <div className="grain pointer-events-none absolute inset-0 -z-10 opacity-50" />
        <div className="mx-auto max-w-6xl px-4 pt-16 pb-10 text-center sm:px-6 sm:pt-24">
          <Pill><span className="h-1.5 w-1.5 rounded-full bg-accent" /> Always-on agents · runs on Cloudflare · any model via OpenRouter</Pill>
          <h1 className="mx-auto mt-7 max-w-4xl text-[44px] leading-[0.98] font-semibold tracking-[-0.035em] sm:text-[76px]">
            Teammates that <span className="font-serif font-normal tracking-[-0.02em] text-accent italic">never</span> clock out.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-muted sm:text-[19px]">
            Drake bots have their own computer, their own memory and their own schedule. Give one a job, close your laptop, and hear back only when it matters — on the web, in your terminal, on Telegram or in Slack.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link to={authed ? "/app" : "/signup"} className="btn btn-accent h-11 rounded-full px-6 text-[15px]">
              Hire your first bot <ArrowRight size={16} />
            </Link>
            <InstallPill />
          </div>
        </div>
        <div className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
          <div className="relative">
            <ProductShot />
            <div className="panel absolute -bottom-8 -left-6 hidden w-64 rotate-[-2deg] p-3 lg:block">
              <div className="mb-2 flex items-center gap-2 text-[11px] text-muted"><MessageCircle size={12} className="text-[#229ED9]" /> Telegram · Drake</div>
              <div className="rounded-2xl rounded-tl-md bg-surface-3 px-3 py-2 text-[12px]">🦖 Engineer: staging deploy is green. 14/14 checks passed.</div>
            </div>
            <div className="panel absolute -right-6 -bottom-10 hidden w-72 rotate-[1.5deg] p-0 lg:block">
              <div className="border-b border-line px-3 py-1.5 font-mono text-[10.5px] text-muted">~ drake</div>
              <pre className="px-3 py-2.5 font-mono text-[11px] leading-relaxed text-text-2">{`› researcher
  Using web_fetch…
  ● Found 3 sources. Brief saved
    to /workspace/brief.md`}</pre>
            </div>
          </div>
        </div>
      </header>

      {/* wakes strip */}
      <section className="border-y border-line bg-bg-2">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-4 py-6 text-[13.5px] text-muted sm:px-6">
          <span className="text-[11px] font-medium tracking-[0.14em] uppercase">Wakes on</span>
          <span className="flex items-center gap-2"><MessageCircle size={15} /> Your messages</span>
          <span className="flex items-center gap-2"><Clock size={15} /> Schedules</span>
          <span className="flex items-center gap-2"><Webhook size={15} /> Webhooks</span>
          <span className="flex items-center gap-2"><Bot size={15} /> Other bots</span>
          <span className="flex items-center gap-2"><ShieldCheck size={15} /> Your approvals</span>
        </div>
      </section>

      {/* how it works */}
      <section id="how" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-[12px] font-medium tracking-[0.14em] text-accent uppercase">How it works</p>
          <h2 className="mt-3 text-[34px] leading-tight font-semibold tracking-[-0.025em] sm:text-[44px]">Asleep when idle. <span className="text-muted">Relentless when there's work.</span></h2>
        </div>
        <div className="mt-12 grid gap-px overflow-hidden rounded-[22px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <div key={s.n} className="bg-surface p-6">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[12px] text-muted">{s.n}</span>
                <span className="text-accent">{s.icon}</span>
              </div>
              <h3 className="mt-8 text-[16px] font-semibold">{s.title}</h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* features */}
      <section id="features" className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <div className="grid gap-4 md:grid-cols-6">
          <Bento className="md:col-span-4" icon={<Terminal size={18} />} title="Its own computer" body="A persistent Linux machine per account, shared by your bots: terminal, files and browser. It sleeps when idle and wakes on the next task, right where it left off.">
            <pre className="rounded-xl border border-line bg-bg-2 p-4 font-mono text-[12px] leading-relaxed text-text-2">{`$ git clone github.com/acme/api && cd api
$ npm test
  ✓ 214 passed (3.1s)
$ echo "all green" > /workspace/report.md`}</pre>
          </Bento>
          <Bento className="md:col-span-2" icon={<ShieldCheck size={18} />} title="Auto Review" body="An independent model checks every sensitive action: allow, ask you, or deny. Unattended approvals expire in 10 minutes.">
            <div className="flex gap-2">
              <span className="chip text-ok"><Check size={12} /> allow</span>
              <span className="chip text-warn">ask</span>
              <span className="chip text-err"><X size={12} /> deny</span>
            </div>
          </Bento>
          <Bento className="md:col-span-2" icon={<Brain size={18} />} title="Memory you can see" body="Core facts in every prompt, long-term notes searched on demand, shared facts for the whole team. Every write shows up, and you can edit any of it.">
            <div className="space-y-1.5 text-[12px]">
              <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">Prefers concise answers <span className="text-muted">· core</span></div>
              <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">Staging is on Cloudflare <span className="text-muted">· shared</span></div>
            </div>
          </Bento>
          <Bento className="md:col-span-2" icon={<Clock size={18} />} title="Routines" body="Schedules in plain cron, in your timezone. Bots can set their own. “Every weekday at 9, brief me.”">
            <div className="flex flex-wrap gap-1.5 font-mono text-[11.5px]">
              <span className="chip">0 9 * * 1-5</span>
              <span className="chip">@daily</span>
              <span className="chip">*/30 * * * *</span>
            </div>
          </Bento>
          <Bento className="md:col-span-2" icon={<Users size={18} />} title="Teams of bots" body="Named bots with jobs. They message each other, share skills, and work together in group rooms.">
            <div className="flex -space-x-2">
              {["🐉", "🦉", "🦖", "🐝", "🦊"].map((e) => (
                <span key={e} className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-surface bg-surface-3 text-[16px]">{e}</span>
              ))}
            </div>
          </Bento>
          <Bento className="md:col-span-3" icon={<Zap size={18} />} title="Cheapest step first" body="Prompts are kept cache-stable, tools load only when needed, context compacts itself, and sub-agents start fresh. A background wake goes to a small model first and only becomes a full turn when it's worth one." />
          <Bento className="md:col-span-3" icon={<Repeat size={18} />} title="Durable by default" body="The same run plan runs on Temporal or Cloudflare Workflows. Every model call and tool call is a memoised step, so retries never send a message twice." />
        </div>
      </section>

      {/* surfaces */}
      <section id="surfaces" className="border-y border-line bg-bg-2">
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-[12px] font-medium tracking-[0.14em] text-accent uppercase">Surfaces</p>
            <h2 className="mt-3 text-[34px] leading-tight font-semibold tracking-[-0.025em] sm:text-[44px]">One brain. Four doors.</h2>
            <p className="mt-4 text-[16px] text-muted">Every surface is a thin client to one central app server. Start a task in approve it from Telegram, watch it finish in your terminal.</p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: <Bot size={18} />, name: "Web", body: "The full app: bots, groups, approvals, memory, routines, and the computer's files." },
              { icon: <Terminal size={18} />, name: "CLI", body: "drake: an interactive terminal UI, plus scriptable send, approve and routine commands." },
              { icon: <MessageCircle size={18} />, name: "Telegram", body: "Your own Telegram bot. Switch bots with /use, and approve actions with inline buttons." },
              { icon: <SlackIcon size={18} />, name: "Slack", body: "Team bots in channels and DMs. Bind a bot to a channel and approve from the thread." },
            ].map((s) => (
              <div key={s.name} className="panel p-5">
                <span className="text-accent">{s.icon}</span>
                <h3 className="mt-4 font-semibold">{s.name}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* architecture */}
      <section id="architecture" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="text-[12px] font-medium tracking-[0.14em] text-accent uppercase">Architecture</p>
            <h2 className="mt-3 text-[34px] leading-tight font-semibold tracking-[-0.025em] sm:text-[44px]">Thin clients. <span className="text-muted">A thick, durable server.</span></h2>
            <ul className="mt-6 space-y-3 text-[14.5px] text-text-2">
              {[
                "One Durable Object per bot holds its transcript, inbox, runs, memory and routines",
                "Runs execute on Cloudflare Workflows or Temporal (hosted on Cloudflare Containers)",
                "Per-account computer on Cloudflare Containers, snapshotted to sleep",
                "Inference through OpenRouter: pick any model per bot",
                "D1 for accounts, skills and connectors · R2 for files",
              ].map((t) => (
                <li key={t} className="flex gap-2.5"><Check size={16} className="mt-0.5 shrink-0 text-accent" /> {t}</li>
              ))}
            </ul>
          </div>
          <div className="panel p-5 font-mono text-[11.5px] sm:p-7">
            <div className="grid grid-cols-4 gap-2 text-center">
              {["Web", "CLI", "Telegram", "Slack"].map((s) => (
                <div key={s} className="rounded-lg border border-line bg-surface-2 py-2 text-text-2">{s}</div>
              ))}
            </div>
            <div className="my-2 text-center text-muted">↓ one tool: send message ↓</div>
            <div className="rounded-xl border border-line-2 bg-surface-2 p-3 text-center">
              <div className="font-semibold text-text">App server · Worker</div>
              <div className="mt-1 text-muted">auth · REST · realtime hub · connectors</div>
            </div>
            <div className="my-2 text-center text-muted">↓</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border p-3" style={{ borderColor: "color-mix(in oklab, var(--accent) 40%, var(--line))", background: "var(--accent-soft)" }}>
                <div className="font-semibold text-text">BotAgent DO</div>
                <div className="mt-1 text-muted">router · inbox · memory · routines</div>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <div className="font-semibold text-text">Run engine</div>
                <div className="mt-1 text-muted">Workflows | Temporal</div>
              </div>
            </div>
            <div className="my-2 text-center text-muted">↓ harness: model ⇄ tools · Auto Review ↓</div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-line bg-surface-2 py-2">Computer</div>
              <div className="rounded-lg border border-line bg-surface-2 py-2">OpenRouter</div>
              <div className="rounded-lg border border-line bg-surface-2 py-2">D1 · R2</div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <div className="relative overflow-hidden rounded-[28px] border border-line bg-surface px-6 py-16 text-center sm:px-12">
          <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(60% 80% at 50% 120%, var(--accent-soft), transparent 70%)" }} />
          <h2 className="relative text-[34px] leading-tight font-semibold tracking-[-0.025em] sm:text-[48px]">Give it a job. <span className="font-serif font-normal text-accent italic">Close the laptop.</span></h2>
          <p className="relative mx-auto mt-4 max-w-xl text-[16px] text-muted">Your first bot, Primary, is ready the moment you sign up.</p>
          <div className="relative mt-8 flex flex-wrap justify-center gap-3">
            <Link to={authed ? "/app" : "/signup"} className="btn btn-primary h-11 rounded-full px-6 text-[15px]">Get started <ArrowRight size={16} /></Link>
            <InstallPill />
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-8 text-[13px] text-muted sm:px-6">
          <span className="flex items-center gap-2"><Logo size={18} /> Drake</span>
          <span>Always-on agents.</span>
          <span className="ml-auto flex items-center gap-5">
            <a href="#architecture" className="hover:text-text">Architecture</a>
            <Link to="/login" className="hover:text-text">Log in</Link>
            <a href="https://github.com/husam-07/drake" className="flex items-center gap-1.5 hover:text-text"><GithubIcon size={14} /> Source</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
