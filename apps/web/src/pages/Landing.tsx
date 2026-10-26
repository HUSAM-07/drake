// The marketing page, in the design system's editorial style (docs/DESIGN.md): warm paper, Switzer
// headlines at a modest scale, mono eyebrows, ink pill buttons, orange used sparingly. Its live
// demos are the product's own components: the iPhone scenes (components/marketing/PhoneScenes.tsx).
import { ArrowRight, ArrowUpRight, Bell, Bot, Brain, Check, Clock, Copy, Cpu, Globe, MessageCircle, Moon, Repeat, Send, ShieldCheck, Sun, Terminal as TerminalIcon, Users, Webhook, X, Zap } from "@/components/icons";
import { useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { GithubIcon, ServiceIcon, SlackIcon, Sparkle } from "@/components/Brand";
import { PhoneScenes } from "@/components/marketing/PhoneScenes";
import { SailWake } from "@/components/marketing/SailWake";
import { BlurFade } from "@/components/ui/blur-fade";
import { Marquee } from "@/components/ui/marquee";
import { NumberTicker } from "@/components/ui/number-ticker";
import { AnimatedSpan, Terminal, TypingAnimation } from "@/components/ui/terminal";
import { getToken } from "../lib/api";
import { useTheme } from "../lib/theme";
import { LG, useMediaQuery } from "../lib/useMediaQuery";
import { Avatar, LiquidButton, Logo, Wordmark } from "../components/ui";

function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`eyebrow ${className}`}>{children}</div>;
}

function InstallPill() {
  const [copied, setCopied] = useState(false);
  const cmd = "npm i -g shipwith";
  return (
    <button
      onClick={() => navigator.clipboard?.writeText(cmd).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
      className="btn btn-outline h-11 gap-3 px-5 font-mono text-[14px]"
      aria-label={`Copy ${cmd}`}
    >
      <span className="text-tertiary">$</span> {cmd}
      {copied ? <Check size={15} /> : <Copy size={15} className="text-muted-foreground" />}
    </button>
  );
}

function SectionHead({ eyebrow, title, sub, className = "" }: { eyebrow: string; title: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <BlurFade inView className={`max-w-[640px] ${className}`}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-4 text-display-lg font-medium sm:text-display-xl">{title}</h2>
      {sub && <p className="mt-4 text-[17px] leading-[1.6] text-muted-foreground">{sub}</p>}
    </BlurFade>
  );
}

function Section({ id, children, className = "" }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`mx-auto max-w-[1200px] px-6 py-20 sm:py-28 ${className}`}>
      {children}
    </section>
  );
}

const SCHEDULE = [
  { t: "00:00", title: "Nightly dependency audit", who: "Engineer", tag: "routine", note: "Opened 2 upgrade PRs. Tests green." },
  { t: "03:12", title: "Staging 5xx spike", who: "Inbox Triage", tag: "webhook", note: "Cheap gate model: self-healed, not worth waking you." },
  { t: "08:00", title: "Morning briefing", who: "Primary", tag: "send_to_user", note: "Your 10:00 moved, deploy is green, 4 comments waiting." },
  { t: "09:41", title: "Asks before wrangler deploy", who: "Engineer", tag: "approval", note: "Auto Review flagged it. You tapped Allow on Telegram." },
  { t: "13:05", title: "Research brief, three threads in parallel", who: "Researcher", tag: "sub-agents", note: "3 sources, 2 risks, 1 recommendation." },
  { t: "23:58", title: "Still on.", who: "Primary", tag: "heartbeat", note: "Nothing new. Back to sleep in 12 seconds." },
];

const STEPS = [
  { n: "01", title: "Something wakes it", icon: <Bell size={18} />, body: "A message from you, a routine on its schedule, a webhook, or a teammate bot. Every wake lands in the bot's inbox." },
  { n: "02", title: "The router decides", icon: <Repeat size={18} />, body: "Duplicates are dropped, humans jump the queue, and bursts merge into one turn. Background noise goes to a cheap model first." },
  { n: "03", title: "It works, durably", icon: <Cpu size={18} />, body: "Each turn is a durable workflow on Temporal or Cloudflare Workflows. It survives crashes and deploys, and can wait hours for you." },
  { n: "04", title: "It reaches you, once", icon: <Send size={18} />, body: "Background work stays quiet. When there's something worth your time, one message lands wherever you are." },
];

// Real integrations only.
const WORKS_WITH: { name: string; mark: ReactNode }[] = [
  { name: "Gmail", mark: <ServiceIcon name="gmail" size={20} /> },
  { name: "Google Drive", mark: <ServiceIcon name="google-drive" size={20} /> },
  { name: "Google Docs", mark: <ServiceIcon name="google-docs" size={20} /> },
  { name: "Slack", mark: <ServiceIcon name="slack" size={20} /> },
  { name: "Telegram", mark: <Send size={20} weight="fill" className="text-chart-3" /> },
  { name: "GitHub", mark: <ServiceIcon name="github" size={20} /> },
  { name: "Supabase", mark: <ServiceIcon name="supabase" size={20} /> },
  { name: "Vercel", mark: <ServiceIcon name="vercel" size={20} /> },
  { name: "Claude", mark: <ServiceIcon name="claude" size={20} /> },
  { name: "OpenAI", mark: <ServiceIcon name="openai" size={20} /> },
  { name: "Gemini", mark: <Sparkle size={20} id="works-gemini" /> },
];

function Feature({ eyebrow, title, body, icon, children, className = "" }: { eyebrow: string; title: string; body: string; icon: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <BlurFade inView className={`flex flex-col rounded-xl bg-card p-7 sm:p-8 ${className}`}>
      <div className="flex items-center gap-2.5 text-muted-foreground">
        {icon}
        <Eyebrow>{eyebrow}</Eyebrow>
      </div>
      <h3 className="mt-5 text-[20px] font-medium tracking-[-0.015em]">{title}</h3>
      <p className="mt-2 max-w-[46ch] text-[15px] leading-[1.6] text-muted-foreground">{body}</p>
      {children && <div className="mt-6 flex-1">{children}</div>}
    </BlurFade>
  );
}

export function Landing() {
  const authed = !!getToken();
  const { theme, toggle: toggleTheme } = useTheme();
  const cta = authed ? "/app" : "/signup";
  const hero = useRef<HTMLElement>(null);
  const heroText = useRef<HTMLDivElement>(null);
  const heroCard = useRef<HTMLDivElement>(null);
  const wide = useMediaQuery(LG);
  return (
    <div className="min-h-full overflow-x-hidden bg-background text-foreground">
      {/* nav */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <nav className="mx-auto flex h-14 max-w-[1200px] items-center gap-6 px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <Logo size={24} />
            <Wordmark className="text-[17px]" />
          </Link>
          <div className="hidden items-center gap-1 text-[14px] text-muted-foreground md:flex">
            {[["#product", "Product"], ["#schedule", "Schedule"], ["#features", "Features"], ["#surfaces", "Surfaces"], ["#architecture", "Architecture"]].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full px-3 py-1.5 transition-colors hover:text-foreground">
                {label}
              </a>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {authed ? (
              <LiquidButton to="/app" className="btn-primary h-9 px-4">Open shipwith</LiquidButton>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost h-9 px-4 max-sm:hidden">Log in</Link>
                <LiquidButton to="/signup" className="btn-primary h-9 px-4">Sign up</LiquidButton>
              </>
            )}
          </div>
        </nav>
      </header>

      <main>
        {/* hero: a Sail's wake runs under it (components/marketing/SailWake.tsx) */}
        <section ref={hero} className="relative isolate overflow-hidden">
          <SailWake section={hero} text={heroText} card={heroCard} bow={wide ? [0.9, 0.8] : [0.88, 0.92]} spacing={wide ? 16 : 11} className="absolute inset-0 -z-10" />
          <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-6 pt-16 pb-28 sm:pt-24 lg:grid-cols-[1fr_1fr] lg:gap-16 lg:pb-36">
            <div ref={heroText} className="min-w-0">
              <BlurFade delay={0.05}>
                <span className="inline-flex items-center gap-2 rounded-full bg-card py-1 pr-3 pl-2 font-mono text-[12px] text-muted-foreground">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inset-0 animate-ping rounded-full bg-brand opacity-60" />
                    <span className="relative h-2 w-2 rounded-full bg-brand" />
                  </span>
                  shipwith --status <span className="text-foreground">always on</span>
                </span>
              </BlurFade>
              <BlurFade delay={0.1}>
                <h1 className="mt-7 text-[44px] leading-[1.05] font-medium tracking-[-0.035em] sm:text-display-2xl">
                  Agents that <span className="font-accent font-normal italic">never</span> clock out.
                </h1>
              </BlurFade>
              <BlurFade delay={0.16}>
                <p className="mt-6 max-w-[46ch] text-[18px] leading-[1.55] text-muted-foreground">
                  Named AI teammates with a shared cloud computer, memory and a schedule. Give one a job, close the laptop, and hear back on the web, in your terminal, on Telegram or in Slack.
                </p>
              </BlurFade>
              <BlurFade delay={0.22} className="mt-9 flex flex-wrap items-center gap-3">
                <LiquidButton to={cta} className="btn-primary h-11 px-6 text-[15px]">
                  Start shipping <ArrowRight size={16} strokeWidth={2.4} />
                </LiquidButton>
                <InstallPill />
              </BlurFade>
            </div>
            <div ref={heroCard} className="min-w-0">
              <BlurFade delay={0.2}>
                <Terminal className="w-full max-w-none border-border bg-card font-mono text-[13px]" startOnView>
                  <TypingAnimation>{"$ npm i -g shipwith && shipwith login"}</TypingAnimation>
                  <AnimatedSpan className="text-success">✓ Signed in as you@acme.io</AnimatedSpan>
                  <TypingAnimation>{'$ shipwith send @primary "triage my inbox every weekday at 9"'}</TypingAnimation>
                  <AnimatedSpan className="text-muted-foreground">↳ Primary scheduled a routine: 0 9 * * 1-5</AnimatedSpan>
                  <TypingAnimation>{'$ shipwith send @builder "add workspaces to the db"'}</TypingAnimation>
                  <AnimatedSpan className="text-muted-foreground">↳ Dry-ran it on acme-prod ✓</AnimatedSpan>
                  <AnimatedSpan className="text-brand">⚑ Builder needs your approval: supabase_apply_migration</AnimatedSpan>
                  <AnimatedSpan className="text-success">✓ Applied in 9.9s · 4 tables</AnimatedSpan>
                </Terminal>
              </BlurFade>
            </div>
          </div>
        </section>

        {/* works with */}
        <div className="border-y border-border py-6">
          <div className="mx-auto flex max-w-[1200px] items-center gap-6 px-6">
            <Eyebrow className="shrink-0 max-sm:hidden">Works with</Eyebrow>
            <Marquee pauseOnHover className="[--duration:36s] [--gap:2.5rem] [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]">
              {WORKS_WITH.map((w) => (
                <span key={w.name} className="flex items-center gap-2 text-[15px] text-foreground-2">
                  {w.mark}
                  {w.name}
                </span>
              ))}
            </Marquee>
          </div>
        </div>

        {/* the phones */}
        <Section id="product">
          <BlurFade inView>
            <h2 className="text-[40px] leading-[1.05] font-medium tracking-[-0.03em] sm:text-display-2xl">
              Talk, delegate, approve.
              <br />
              <span className="text-muted-foreground">All in one place.</span>
            </h2>
          </BlurFade>
          <div className="mt-12 sm:mt-16">
            <PhoneScenes />
          </div>
        </Section>

        {/* numbers */}
        <div className="border-y border-border">
          <div className="mx-auto grid max-w-[1200px] grid-cols-2 lg:grid-cols-4">
            {[
              { k: "Always on", v: 24, suffix: "/7", d: "Sleeps only when idle" },
              { k: "Surfaces", v: 4, suffix: "", d: "Web · CLI · Telegram · Slack" },
              { k: "Approval timeout", v: 10, suffix: "m", d: "Then it moves on" },
              { k: "Naps taken", v: 0, suffix: "", d: "Since the first deploy" },
            ].map((s, i) => (
              <div key={s.k} className={`px-6 py-10 ${i % 2 ? "border-l border-border" : ""} ${i === 2 ? "lg:border-l" : ""} ${i > 1 ? "border-t border-border lg:border-t-0" : ""}`}>
                <Eyebrow>{s.k}</Eyebrow>
                <div className="mt-3 text-display-lg font-medium tabular-nums sm:text-display-xl">
                  <NumberTicker value={s.v} startValue={s.v === 0 ? 3 : 0} direction={s.v === 0 ? "down" : "up"} />
                  {s.suffix}
                </div>
                <div className="mt-2 text-[14px] text-muted-foreground">{s.d}</div>
              </div>
            ))}
          </div>
        </div>

        {/* schedule */}
        <Section id="schedule" className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr]">
          <SectionHead eyebrow="The schedule" title="A Tuesday in the life of a bot that never sleeps." sub="Wakes come from everywhere. Most of them never reach you." />
          <div className="divide-y divide-border rounded-xl bg-card">
            {SCHEDULE.map((s) => (
              <div key={s.t} className="grid grid-cols-[56px_1fr] gap-x-4 px-5 py-4 sm:grid-cols-[72px_1fr_auto] sm:px-6">
                <div className="font-mono text-[13px] text-muted-foreground tabular-nums">{s.t}</div>
                <div className="min-w-0">
                  <div className="text-[15.5px] font-medium">{s.title}</div>
                  <div className="mt-0.5 text-[14px] text-muted-foreground">
                    <span className="text-foreground-2">{s.who}</span> · {s.note}
                  </div>
                </div>
                <div className="col-start-2 mt-2 sm:col-start-auto sm:mt-0">
                  <span className={`inline-flex h-6 items-center rounded-full px-2.5 font-mono text-[11px] tracking-[0.04em] uppercase ${s.tag === "approval" ? "bg-brand-subtle text-brand" : "bg-muted text-foreground-2"}`}>{s.tag}</span>
                </div>
              </div>
            ))}
          </div>
        </Section>

        {/* how it works */}
        <Section id="how" className="pt-0 sm:pt-0">
          <SectionHead eyebrow="How it works" title={<>Asleep when idle. <span className="text-muted-foreground">Relentless when there's work.</span></>} />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <BlurFade key={s.n} inView delay={i * 0.05} className="rounded-xl bg-card p-6">
                <div className="flex items-center justify-between text-muted-foreground">
                  {s.icon}
                  <span className="font-mono text-[13px] text-tertiary">{s.n}</span>
                </div>
                <h3 className="mt-8 text-[18px] font-medium">{s.title}</h3>
                <p className="mt-2 text-[14.5px] leading-[1.6] text-muted-foreground">{s.body}</p>
              </BlurFade>
            ))}
          </div>
        </Section>

        {/* features */}
        <Section id="features" className="pt-0 sm:pt-0">
          <SectionHead eyebrow="Features" title="Built like infrastructure. Feels like a teammate." />
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            <Feature className="md:col-span-2" eyebrow="Computer" icon={<TerminalIcon size={16} />} title="A computer to work on" body="A persistent Linux machine per account, shared by your bots: terminal, files and browser. It sleeps when idle and wakes on the next task, right where it left off.">
              <pre className="overflow-x-auto rounded-lg bg-background p-5 font-mono text-[13px] leading-relaxed text-foreground-2">
                <span className="text-tertiary">$</span> git clone github.com/acme/api && cd api{"\n"}
                <span className="text-tertiary">$</span> npm test{"\n"}
                {"  "}<span className="text-success">✓ 214 passed</span> <span className="text-tertiary">(3.1s)</span>{"\n"}
                <span className="text-tertiary">$</span> echo "all green" &gt; /workspace/report.md
              </pre>
            </Feature>
            <Feature eyebrow="Safety" icon={<ShieldCheck size={16} />} title="Auto Review" body="An independent model checks every sensitive action. Unattended approvals expire in 10 minutes.">
              <div className="flex flex-wrap gap-2 font-mono text-[12px] uppercase">
                <span className="inline-flex items-center gap-1 rounded-full bg-success-subtle px-3 py-1 text-success"><Check size={12} strokeWidth={3} /> Allow</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-subtle px-3 py-1 text-brand">Ask</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive-subtle px-3 py-1 text-destructive"><X size={12} strokeWidth={3} /> Deny</span>
              </div>
            </Feature>
            <Feature eyebrow="Memory" icon={<Brain size={16} />} title="Memory you can see" body="Core facts in every prompt, notes searched on demand, shared facts for the team. Every write shows up, and you can edit any of it.">
              <div className="divide-y divide-border rounded-lg bg-background text-[14px]">
                <div className="flex justify-between px-4 py-2.5">Prefers concise answers <span className="font-mono text-[11px] text-muted-foreground uppercase">core</span></div>
                <div className="flex justify-between px-4 py-2.5">Staging is on Cloudflare <span className="font-mono text-[11px] text-muted-foreground uppercase">shared</span></div>
              </div>
            </Feature>
            <Feature eyebrow="Routines" icon={<Clock size={16} />} title="Routines" body="Schedules in plain cron, in your timezone. Bots can set their own: “every weekday at 9, brief me.”">
              <div className="flex flex-wrap gap-1.5 font-mono text-[13px]">
                {["0 9 * * 1-5", "@daily", "*/30 * * * *"].map((c) => (
                  <span key={c} className="chip h-7 bg-background px-3">{c}</span>
                ))}
              </div>
            </Feature>
            <Feature eyebrow="Teams" icon={<Users size={16} />} title="Teams of bots" body="Named bots with jobs, grouped into projects with a shared task board. They message each other and work together in group rooms.">
              <div className="flex -space-x-2.5">
                {["⛵", "🦉", "🦖", "🐝", "🦊"].map((e) => (
                  <span key={e} className="rounded-full ring-4 ring-card">
                    <Avatar emoji={e} size={44} />
                  </span>
                ))}
              </div>
            </Feature>
            <Feature eyebrow="Cost" icon={<Zap size={16} />} title="Cheapest step first" body="Prompts stay cache-stable, tools load only when needed, context compacts itself, and sub-agents start fresh. A background wake goes to a small model first." />
            <Feature className="md:col-span-2" eyebrow="Durability" icon={<Repeat size={16} />} title="Durable by default" body="The same run plan runs on Temporal or Cloudflare Workflows. Every model call and tool call is a memoised step, so retries never send a message twice." />
          </div>
        </Section>

        {/* surfaces */}
        <Section id="surfaces" className="pt-0 sm:pt-0">
          <SectionHead eyebrow="Surfaces" title="One brain. Four doors." sub="Every surface is a thin client to one central app server. Start a task in Slack, approve it from Telegram, watch it finish in your terminal." />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: <Globe size={20} />, name: "Web", body: "The full app: bots, projects, approvals, memory, routines, and the computer's files." },
              { icon: <TerminalIcon size={20} />, name: "Terminal", body: "shipwith: an interactive TUI, plus scriptable send, approve and routine commands." },
              { icon: <Send size={20} />, name: "Telegram", body: "Your own Telegram bot. Switch bots with /use, and approve actions with buttons." },
              { icon: <SlackIcon size={19} />, name: "Slack", body: "Team bots in channels and DMs. Bind a bot to a channel, approve in the thread." },
            ].map((s, i) => (
              <BlurFade key={s.name} inView delay={i * 0.05} className="rounded-xl bg-card p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-background text-foreground">{s.icon}</span>
                <h3 className="mt-6 text-[18px] font-medium">{s.name}</h3>
                <p className="mt-1.5 text-[14.5px] leading-[1.6] text-muted-foreground">{s.body}</p>
              </BlurFade>
            ))}
          </div>
        </Section>

        {/* architecture */}
        <Section id="architecture" className="grid gap-12 pt-0 sm:pt-0 lg:grid-cols-2">
          <div>
            <SectionHead eyebrow="Architecture" title={<>Thin clients. <span className="text-muted-foreground">A thick, durable server.</span></>} />
            <ul className="mt-8 divide-y divide-border">
              {[
                "One Durable Object per bot holds its transcript, inbox, runs, memory and routines",
                "Runs execute on Cloudflare Workflows or Temporal",
                "One computer per account on Cloudflare Containers, shared by its bots, backed up to R2",
                "Bring your own OpenRouter key: pick any model per bot, pay providers directly",
                "D1 for accounts, skills and connectors · R2 for files",
              ].map((t) => (
                <li key={t} className="flex gap-3 py-3.5 text-[15px] text-foreground-2">
                  <Check size={16} className="mt-0.5 shrink-0 text-success" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <BlurFade inView className="self-center rounded-xl bg-card p-6 font-mono text-[12.5px] sm:p-8">
            <div className="grid grid-cols-4 gap-2 text-center">
              {["Web", "CLI", "Telegram", "Slack"].map((s) => (
                <div key={s} className="rounded-full bg-background py-2">{s}</div>
              ))}
            </div>
            <div className="my-3 text-center text-[11px] text-muted-foreground uppercase">↓ one tool: send message ↓</div>
            <div className="rounded-lg bg-background p-4 text-center">
              <div className="font-sans text-[15px] font-medium">App server · Worker</div>
              <div className="mt-0.5 text-muted-foreground">auth · REST · realtime hub · connectors</div>
            </div>
            <div className="my-3 text-center text-muted-foreground">↓</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-primary p-4 text-primary-foreground">
                <div className="font-sans text-[15px] font-medium">BotAgent DO</div>
                <div className="mt-0.5 opacity-70">router · inbox · memory · routines</div>
              </div>
              <div className="rounded-lg bg-background p-4">
                <div className="font-sans text-[15px] font-medium">Run engine</div>
                <div className="mt-0.5 text-muted-foreground">Workflows | Temporal</div>
              </div>
            </div>
            <div className="my-3 text-center text-[11px] text-muted-foreground uppercase">↓ harness: model ⇄ tools · Auto Review ↓</div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {["Computer", "OpenRouter", "D1 · R2"].map((s) => (
                <div key={s} className="rounded-full bg-background py-2">{s}</div>
              ))}
            </div>
          </BlurFade>
        </Section>

        {/* wakes */}
        <div className="border-y border-border">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-2 px-6 py-8">
            <Eyebrow className="mr-3">Wakes on</Eyebrow>
            {[
              [<MessageCircle size={14} key="a" />, "Your messages"],
              [<Clock size={14} key="b" />, "Schedules"],
              [<Webhook size={14} key="c" />, "Webhooks"],
              [<Bot size={14} key="d" />, "Other bots"],
              [<ShieldCheck size={14} key="e" />, "Your approvals"],
            ].map(([icon, label]) => (
              <span key={label as string} className="inline-flex h-9 items-center gap-2 rounded-full bg-card px-4 text-[14px] text-foreground-2">
                {icon}
                {label}
              </span>
            ))}
          </div>
        </div>

        {/* CTA */}
        <Section className="text-center">
          <BlurFade inView className="mx-auto max-w-3xl">
            <Eyebrow>Your first bot is ready</Eyebrow>
            <h2 className="mt-5 text-[40px] leading-[1.05] font-medium tracking-[-0.03em] sm:text-display-2xl">
              Give it a job. <span className="font-accent font-normal italic text-muted-foreground">Close the laptop.</span>
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-[17px] text-muted-foreground">Primary is waiting the moment you sign up. It already knows how to use its computer.</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <LiquidButton to={cta} className="btn-primary h-11 px-6 text-[15px]">
                Get started <ArrowRight size={16} strokeWidth={2.4} />
              </LiquidButton>
              <InstallPill />
            </div>
          </BlurFade>
        </Section>

        {/* footer */}
        <footer className="border-t border-border">
          <div className="mx-auto grid max-w-[1200px] gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2.5">
                <Logo size={22} />
                <Wordmark className="text-[16px]" />
              </div>
              <p className="mt-4 max-w-[30ch] text-[14px] text-muted-foreground">The always-on agent. It works while you don't.</p>
            </div>
            {[
              ["Product", [["#product", "Product"], ["#schedule", "Schedule"], ["#features", "Features"], ["#architecture", "Architecture"]]],
              ["Surfaces", [["/app", "Web app"], ["#surfaces", "Terminal"], ["#surfaces", "Telegram"], ["#surfaces", "Slack"]]],
              ["Resources", [["https://github.com/husam-07/drake", "Source"], ["/brand", "Brand"], ["/login", "Log in"], ["/privacy", "Privacy"], ["/terms", "Terms"]]],
            ].map(([head, links]) => (
              <div key={head as string}>
                <Eyebrow>{head as string}</Eyebrow>
                <ul className="mt-4 space-y-2.5 text-[14px] text-muted-foreground">
                  {(links as string[][]).map(([href, label]) => (
                    <li key={label}>
                      <a href={href} className="inline-flex items-center gap-1 transition-colors hover:text-foreground">
                        {label === "Source" && <GithubIcon size={13} />}
                        {label}
                        {href.startsWith("http") && <ArrowUpRight size={12} />}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-3 border-t border-border px-6 py-5 text-[13px] text-muted-foreground">
            <span className="inline-flex items-center gap-2 text-foreground-2">
              <span className="h-2 w-2 rounded-full bg-success" /> All bots always on
            </span>
            <span>© 2026 shipwith</span>
            <button onClick={toggleTheme} className="btn btn-ghost btn-icon ml-auto h-8 w-8" aria-label="Toggle appearance" title="Toggle appearance">
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}
