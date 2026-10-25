import { useTheme } from "../lib/theme";
import { ArrowRight, ArrowUpRight, Bell, Bot, Brain, Check, Clock, Copy, Cpu, Globe, MessageCircle, Moon, Repeat, Send, ShieldCheck, Sun, Terminal, Users, Webhook, X, Zap } from "@/components/icons";
import { motion } from "motion/react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { getToken } from "../lib/api";
import { ShipHero } from "../components/AsciiArt";
import { Avatar, LiquidButton, Logo } from "../components/ui";
import { GithubIcon, SlackIcon } from "@/components/Brand";

// Marketing site in the Vercel Ship language: pure black, Geist, a hairline grid
// with crosshair markers, mono eyebrows and white pill CTAs.

const spring = { type: "spring" as const, stiffness: 260, damping: 30 };
const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { type: "spring" as const, stiffness: 140, damping: 24 },
};

/** The "+" that marks grid intersections. */
function Cross({ className = "" }: { className?: string }) {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden className={`pointer-events-none absolute z-10 text-tertiary ${className}`}>
      <path d="M6.5 0v13M0 6.5h13" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
const corners = (
  <>
    <Cross className="-top-[7px] -left-[7px]" />
    <Cross className="-top-[7px] -right-[7px]" />
  </>
);

function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`eyebrow ${className}`}>{children}</div>;
}

function InstallPill() {
  const [copied, setCopied] = useState(false);
  const cmd = "npm i -g shipwith";
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      onClick={() => navigator.clipboard?.writeText(cmd).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
      className="btn btn-secondary h-12 gap-3 px-5 font-mono text-[14px]"
    >
      <span className="text-tertiary">$</span> {cmd}
      {copied ? <Check size={15} /> : <Copy size={15} className="text-muted-foreground" />}
    </motion.button>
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

// A static miniature of the real app, in monochrome Liquid Glass.
function ProductShot() {
  const row = (e: string, n: string, s: string, st: "" | "working" | "waiting", active = false) => (
    <div key={n} className={`relative flex items-center gap-2.5 rounded-[12px] px-2 py-1.5 ${active ? "bg-secondary shadow-[inset_0_1px_0_rgb(255_255_255/0.1)]" : ""}`}>
      <Avatar emoji={e} size={26} status={st || undefined} />
      <span className="min-w-0">
        <span className="block text-[12.5px] font-medium">{n}</span>
        <span className={`block truncate text-[11px] ${st ? "text-foreground-2" : "text-muted-foreground"}`}>{s}</span>
      </span>
    </div>
  );
  return (
    <div className="glass overflow-hidden rounded-[var(--radius-2xl)] p-2 text-left">
      <div className="relative grid grid-cols-[220px_1fr] gap-2 max-sm:grid-cols-1">
        <div className="glass space-y-0.5 rounded-[26px] p-2.5 max-sm:hidden">
          <div className="relative mb-2 flex items-center gap-2 px-1 pt-1 text-[14px] font-semibold tracking-tight"><Logo size={22} /> shipwith</div>
          {row("⛵", "Primary", "Briefing sent", "", true)}
          {row("🦉", "Researcher", "Using web_fetch…", "working")}
          {row("🦖", "Engineer", "Waiting for you", "waiting")}
          {row("🐝", "Inbox Triage", "Nothing urgent", "")}
        </div>
        <div className="relative flex min-h-[400px] flex-col rounded-[26px] bg-background/60">
          <div className="flex items-center gap-2 p-3">
            <span className="glass flex items-center gap-2 rounded-full py-1 pr-3 pl-1">
              <Avatar emoji="⛵" size={24} />
              <span className="relative text-[12.5px] font-medium">Primary</span>
            </span>
          </div>
          <div className="flex-1 space-y-3 px-4 pb-3 text-[12.5px]">
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted py-0.5 pr-2.5 pl-0.5 text-[11px] shadow-[inset_0_0_0_1px_var(--border)]">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground"><Clock size={9} strokeWidth={3} /></span>
                <b className="font-medium">Routine fired</b> <span className="text-muted-foreground">Morning briefing · 8:00</span>
              </span>
            </div>
            <div className="flex gap-2.5">
              <Avatar emoji="⛵" size={24} />
              <div className="min-w-0">
                <div className="mb-1 flex items-center gap-1.5 text-[11px]"><b className="font-medium">Primary</b><span className="rounded-full px-1.5 font-mono text-[9.5px] tracking-wide text-muted-foreground uppercase shadow-[inset_0_0_0_1px_var(--border-strong)]">Sent to you</span></div>
                <div className="bubble-them px-3 py-2 text-[12.5px] leading-snug">Good morning. Your 10:00 moved to 10:30, last night's deploy is green, and the Q3 doc has 4 comments waiting on you.</div>
              </div>
            </div>
            <div className="flex justify-end"><div className="bubble-me px-3 py-2">Ship the fix to staging</div></div>
            <div className="squircle ml-8 overflow-hidden rounded-[20px] bg-card p-3 shadow-[0_0_0_1px_var(--border-strong),0_10px_24px_-12px_rgb(0_0_0/0.5)]">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground"><Bell size={12} strokeWidth={2.6} /></span>
                <b className="text-[12.5px] font-medium">Allow Engineer to run a command?</b>
              </div>
              <div className="mt-2 rounded-[10px] bg-muted px-2.5 py-1.5 font-mono text-[11px]">wrangler deploy --env staging</div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11.5px] font-medium">
                <span className="rounded-full bg-secondary py-1.5 text-center">Don't Allow</span>
                <span className="rounded-full bg-primary py-1.5 text-center text-primary-foreground">Allow</span>
              </div>
            </div>
          </div>
          <div className="glass m-3 mt-0 flex items-center rounded-full py-1 pr-1 pl-4 text-[12.5px] text-tertiary">
            <span className="relative flex-1">Message Primary</span>
            <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground"><ArrowRight size={14} className="-rotate-90" strokeWidth={3} /></span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Notification({ icon, app, title, body, time, className = "", delay = 0 }: { icon: ReactNode; app: string; title: string; body: string; time: string; className?: string; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -16, scale: 0.9, filter: "blur(10px)" }}
      animate={{ opacity: 1, y: [0, -6, 0], scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
      transition={{ opacity: { delay, duration: 0.5 }, filter: { delay, duration: 0.5 }, scale: { delay, type: "spring", stiffness: 300, damping: 18 }, y: { delay: delay + 0.6, duration: 6, repeat: Infinity, ease: "easeInOut" } }}
      className={`glass lens absolute w-[300px] rounded-[26px] p-3 ${className}`}
    >
      <div className="relative flex gap-3">
        <span className="avatar-shape flex h-[38px] w-[38px] shrink-0 items-center justify-center bg-primary text-primary-foreground">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between font-mono text-[10.5px] tracking-wide text-muted-foreground uppercase">
            <span>{app}</span>
            <span>{time}</span>
          </div>
          <div className="text-[14px] leading-tight font-medium">{title}</div>
          <div className="text-[13px] leading-snug text-foreground-2">{body}</div>
        </div>
      </div>
    </motion.div>
  );
}

function Cell({ className = "", eyebrow, title, body, icon, children }: { className?: string; eyebrow?: string; title: string; body: string; icon: ReactNode; children?: ReactNode }) {
  return (
    <motion.div {...reveal} className={`group relative flex flex-col p-8 transition-colors hover:bg-card sm:p-10 ${className}`}>
      <div className="flex items-center gap-3 text-muted-foreground">
        <span className="flex h-8 w-8 items-center justify-center rounded-full text-foreground shadow-[inset_0_0_0_1px_var(--border-strong)]">{icon}</span>
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      </div>
      <h3 className="mt-6 text-[22px] leading-[1.2] font-semibold tracking-[-0.035em]">{title}</h3>
      <p className="mt-2 max-w-[46ch] text-[15.5px] leading-[1.6] text-muted-foreground">{body}</p>
      {children && <div className="mt-7 flex-1">{children}</div>}
    </motion.div>
  );
}

function SectionHead({ eyebrow, title, sub }: { eyebrow: string; title: ReactNode; sub?: string }) {
  return (
    <div className="relative px-6 pt-20 pb-12 sm:px-12">
      {corners}
      <motion.div {...reveal}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="mt-4 max-w-[22ch] text-[34px] leading-[1.05] font-semibold tracking-[-0.05em] sm:text-[48px]">{title}</h2>
        {sub && <p className="mt-4 max-w-[60ch] text-[17px] leading-[1.6] text-muted-foreground">{sub}</p>}
      </motion.div>
    </div>
  );
}

export function Landing() {
  const authed = !!getToken();
  const { theme, toggle: toggleTheme } = useTheme();
  const dark = theme === "dark";
  const cta = authed ? "/app" : "/signup";
  return (
    <div className="min-h-full overflow-x-hidden bg-background text-foreground">
      {/* nav */}
      <header className="sticky top-0 z-40 border-b border-border bg-[color-mix(in_oklab,var(--background)_72%,transparent)] pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150">
        <nav className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <Logo size={26} />
            <span className="text-[17px] font-semibold tracking-[-0.04em]">shipwith</span>
            <span className="hidden rounded-full px-2 py-0.5 font-mono text-[11px] text-muted-foreground shadow-[inset_0_0_0_1px_var(--border-strong)] sm:inline">26</span>
          </Link>
          <div className="hidden items-center gap-1 text-[14px] text-muted-foreground md:flex">
            {[["#schedule", "Schedule"], ["#how", "How it works"], ["#features", "Features"], ["#surfaces", "Surfaces"], ["#architecture", "Architecture"]].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full px-3 py-1.5 transition-colors hover:bg-muted hover:text-foreground">{label}</a>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {authed ? (
              <LiquidButton to="/app" className="btn-primary h-9 px-4">Open shipwith</LiquidButton>
            ) : (
              <>
                <Link to="/login" className="btn btn-secondary h-9 px-4 max-sm:hidden">Log In</Link>
                <LiquidButton to="/signup" className="btn-primary h-9 px-4">Sign Up</LiquidButton>
              </>
            )}
          </div>
        </nav>
      </header>

      <main className="guides relative mx-auto max-w-[1200px]">
        {/* hero */}
        <section className="relative overflow-hidden border-b border-border">
          <div className="pointer-events-none absolute inset-0 grid-bg opacity-60 [mask-image:radial-gradient(80%_70%_at_70%_40%,#000_10%,transparent_75%)]" />
          <div className="pointer-events-none absolute top-[-20%] right-[-10%] h-[620px] w-[620px] rounded-full bg-[var(--foreground)] opacity-[0.06] blur-[120px]" />
          <div className="relative grid grid-cols-1 lg:grid-cols-[1fr_1.05fr]">
            <div className="flex min-w-0 flex-col justify-center px-6 pt-16 pb-14 sm:px-12 lg:border-r lg:border-border lg:py-28">
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="flex items-center gap-3">
                <span className="inline-flex items-center gap-2 rounded-full py-1 pr-3 pl-2 font-mono text-[12px] shadow-[inset_0_0_0_1px_var(--border-strong)]">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inset-0 animate-ping rounded-full bg-[var(--foreground)] opacity-50" />
                    <span className="relative h-2 w-2 rounded-full bg-[var(--foreground)]" />
                  </span>
                  shipwith --status <span className="text-foreground">always on</span>
                </span>
              </motion.div>
              <motion.h1
                initial={{ opacity: 0, y: 18, filter: "blur(10px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ ...spring, delay: 0.05 }}
                className="mt-8 text-[50px] leading-[0.96] font-semibold tracking-[-0.06em] sm:text-[70px] xl:text-[80px]"
              >
                Meet shipwith,
                <br />
                the <span className="font-pixel text-[0.8em] font-normal tracking-[-0.02em]">always&#8209;on</span>
                <br />
                agent.
              </motion.h1>
              <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.12 }} className="mt-8 max-w-[34ch] text-[20px] leading-[1.45] tracking-[-0.02em] text-foreground-2 sm:text-[22px]">
                It works nights, skips lunch, and only bugs you when it actually matters. <span className="text-tertiary">Your coffee machine could never.</span>
              </motion.p>
              <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.16 }} className="mt-4 max-w-[52ch] text-[16px] leading-[1.6] text-muted-foreground">
                A cloud computer to work on, plus its own memory and schedule. Give it a job, close the laptop, and hear back on the web, in your terminal, on Telegram or in Slack.
              </motion.p>
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.2 }} className="mt-10 flex flex-wrap items-center gap-3">
                <LiquidButton to={cta} shimmer className="btn-primary h-12 px-6 text-[15px]">
                  Start shipping <ArrowRight size={17} strokeWidth={2.2} />
                </LiquidButton>
                <InstallPill />
              </motion.div>
            </div>

            <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: 0.1 }} className="relative flex min-w-0 flex-col justify-center gap-4 px-6 pb-14 sm:px-12 lg:py-20 lg:pl-10">
              <ShipHero />
              <div className="flex min-w-0 items-center gap-2 overflow-hidden font-mono text-[12px] whitespace-nowrap text-muted-foreground sm:text-[13px]">
                <span className="text-foreground">shipwith@cloud</span>
                <span className="hidden sm:inline">~ %</span>
                <span className="text-foreground-2">uptime</span>
                <span>→</span>
                <span className="min-w-0 truncate">24/7 · 0 naps · ships while you sleep</span>
                <span className="cursor-blink inline-block h-[1.1em] w-[0.55em] shrink-0 bg-[var(--foreground)]" />
              </div>
            </motion.div>
          </div>
        </section>

        {/* stats */}
        <section className="relative border-b border-border">
          {corners}
          <div className="cells grid-cols-2 lg:grid-cols-4">
            {[
              ["Uptime", "24/7", "Sleeps only when idle"],
              ["Naps taken", "0", "Since the first deploy"],
              ["Surfaces", "4", "Web · CLI · Telegram · Slack"],
              ["Approval timeout", "10m", "Then it moves on"],
            ].map(([k, v, d], i) => (
              <motion.div key={k} {...reveal} transition={{ ...reveal.transition, delay: i * 0.05 }} className="px-6 py-8 sm:px-10 sm:py-10">
                <Eyebrow>{k}</Eyebrow>
                <div className="mt-3 font-pixel text-[44px] leading-none sm:text-[56px]">{v}</div>
                <div className="mt-3 text-[13px] text-muted-foreground">{d}</div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* schedule */}
        <section id="schedule" className="relative border-b border-border">
          <div className="grid lg:grid-cols-[0.8fr_1.2fr]">
            <div className="relative lg:border-r lg:border-border">
              <SectionHead eyebrow="The schedule" title="A Tuesday in the life of a bot that never sleeps." sub="Wakes come from everywhere. Most of them never reach you." />
            </div>
            <div className="relative lg:pt-8">
              {SCHEDULE.map((s, i) => (
                <motion.div key={s.t} {...reveal} transition={{ ...reveal.transition, delay: i * 0.04 }} className="group grid grid-cols-[64px_1fr] gap-x-5 border-t border-border px-6 py-5 transition-colors first:border-t-0 hover:bg-card sm:grid-cols-[88px_1fr_auto] sm:px-10">
                  <div className="font-mono text-[14px] text-muted-foreground tabular-nums">{s.t}</div>
                  <div className="min-w-0">
                    <div className="text-[16px] font-medium tracking-[-0.02em]">{s.title}</div>
                    <div className="mt-1 text-[14px] text-muted-foreground">
                      <span className="text-foreground-2">{s.who}</span> · {s.note}
                    </div>
                  </div>
                  <div className="col-start-2 mt-3 sm:col-start-auto sm:mt-0">
                    <span className="inline-flex h-6 items-center rounded-full px-2.5 font-mono text-[11px] tracking-[0.04em] text-foreground-2 uppercase shadow-[inset_0_0_0_1px_var(--border-strong)] group-hover:bg-primary group-hover:text-primary-foreground group-hover:shadow-none">{s.tag}</span>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* how it works */}
        <section id="how" className="relative border-b border-border">
          <SectionHead eyebrow="How it works" title={<>Asleep when idle. <span className="text-muted-foreground">Relentless when there's work.</span></>} />
          <div className="cells grid-cols-1 border-t border-border sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <motion.div key={s.n} {...reveal} transition={{ ...reveal.transition, delay: i * 0.05 }} className="relative p-8 transition-colors hover:bg-card">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full shadow-[inset_0_0_0_1px_var(--border-strong)]">{s.icon}</span>
                  <span className="font-pixel text-[28px] text-tertiary">{s.n}</span>
                </div>
                <h3 className="mt-10 text-[19px] font-semibold tracking-[-0.03em]">{s.title}</h3>
                <p className="mt-2 text-[14.5px] leading-[1.6] text-muted-foreground">{s.body}</p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* product */}
        <section className="relative overflow-hidden border-b border-border">
          <SectionHead eyebrow="The app" title="Every bot, one sidebar." sub="Apple-grade Liquid Glass, in black and white. Approvals, memory, routines and the computer, all a tap away." />
          <div className="relative px-4 pb-20 sm:px-12">
            <div className="pointer-events-none absolute inset-0 grid-bg opacity-70 [mask-image:radial-gradient(70%_60%_at_50%_40%,#000_20%,transparent_80%)]" />
            <div className="relative mx-auto max-w-[980px]">
              <motion.div {...reveal}>
                <ProductShot />
              </motion.div>
              <Notification className="top-[56%] -left-12 hidden xl:block" delay={0.6} app="Telegram" time="now" title="🦖 Engineer" body="Staging deploy is green. 14/14 checks passed." icon={<Send size={17} strokeWidth={2.2} />} />
              <Notification className="-right-12 -bottom-20 hidden xl:block" delay={1} app="Slack · #launch" time="2m ago" title="🦉 Researcher" body="Brief is ready: 3 sources, 2 risks, 1 recommendation." icon={<SlackIcon size={17} />} />
            </div>
          </div>
        </section>

        {/* features */}
        <section id="features" className="relative border-b border-border">
          <SectionHead eyebrow="Features" title="Built like infrastructure. Feels like a teammate." />
          <div className="cells grid-cols-1 border-t border-border md:grid-cols-3">
            <Cell className="md:col-span-2" eyebrow="Computer" icon={<Terminal size={15} />} title="A computer to work on" body="A persistent Linux machine per account, shared by your bots: terminal, files and browser. It sleeps when idle and wakes on the next task, right where it left off.">
              <pre className="overflow-x-auto rounded-[14px] bg-card p-5 font-mono text-[13px] leading-relaxed text-foreground-2 shadow-[inset_0_0_0_1px_var(--border)]">
                <span className="text-tertiary">$</span> git clone github.com/acme/api && cd api{"\n"}
                <span className="text-tertiary">$</span> npm test{"\n"}
                {"  "}<span className="text-foreground">✓ 214 passed</span> <span className="text-tertiary">(3.1s)</span>{"\n"}
                <span className="text-tertiary">$</span> echo "all green" &gt; /workspace/report.md
              </pre>
            </Cell>
            <Cell eyebrow="Safety" icon={<ShieldCheck size={15} />} title="Auto Review" body="An independent model checks every sensitive action. Unattended approvals expire in 10 minutes.">
              <div className="flex flex-wrap gap-2 font-mono text-[12px] uppercase">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-primary-foreground"><Check size={12} strokeWidth={3} /> Allow</span>
                <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 shadow-[inset_0_0_0_1px_var(--border-strong)]">Ask</span>
                <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)]"><X size={12} strokeWidth={3} /> Deny</span>
              </div>
            </Cell>
            <Cell eyebrow="Memory" icon={<Brain size={15} />} title="Memory you can see" body="Core facts in every prompt, notes searched on demand, shared facts for the team. Every write shows up, and you can edit any of it.">
              <div className="grouped text-[14px]">
                <div className="flex justify-between px-4 py-2.5">Prefers concise answers <span className="font-mono text-[11px] text-muted-foreground uppercase">core</span></div>
                <div className="flex justify-between px-4 py-2.5">Staging is on Cloudflare <span className="font-mono text-[11px] text-muted-foreground uppercase">shared</span></div>
              </div>
            </Cell>
            <Cell eyebrow="Routines" icon={<Clock size={15} />} title="Routines" body="Schedules in plain cron, in your timezone. Bots can set their own: “every weekday at 9, brief me.”">
              <div className="flex flex-wrap gap-1.5 font-mono text-[13px]">
                <span className="chip h-7 px-3">0 9 * * 1-5</span>
                <span className="chip h-7 px-3">@daily</span>
                <span className="chip h-7 px-3">*/30 * * * *</span>
              </div>
            </Cell>
            <Cell eyebrow="Teams" icon={<Users size={15} />} title="Teams of bots" body="Named bots with jobs. They message each other, share skills, and work together in group rooms.">
              <div className="flex -space-x-2.5">
                {["⛵", "🦉", "🦖", "🐝", "🦊"].map((e) => (
                  <span key={e} className="rounded-full ring-4 ring-[var(--background)]"><Avatar emoji={e} size={44} /></span>
                ))}
              </div>
            </Cell>
            <Cell eyebrow="Cost" icon={<Zap size={15} />} title="Cheapest step first" body="Prompts stay cache-stable, tools load only when needed, context compacts itself, and sub-agents start fresh. A background wake goes to a small model first." />
            <Cell className="md:col-span-2" eyebrow="Durability" icon={<Repeat size={15} />} title="Durable by default" body="The same run plan runs on Temporal or Cloudflare Workflows. Every model call and tool call is a memoised step, so retries never send a message twice." />
          </div>
        </section>

        {/* surfaces */}
        <section id="surfaces" className="relative border-b border-border">
          <SectionHead eyebrow="Surfaces" title="One brain. Four doors." sub="Every surface is a thin client to one central app server. Start a task in Slack, approve it from Telegram, watch it finish in your terminal." />
          <div className="cells grid-cols-1 border-t border-border sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: <Globe size={20} />, name: "Web", body: "The full app: bots, groups, approvals, memory, routines, and the computer's files." },
              { icon: <Terminal size={20} />, name: "Terminal", body: "shipwith: an interactive TUI, plus scriptable send, approve and routine commands." },
              { icon: <Send size={19} />, name: "Telegram", body: "Your own Telegram bot. Switch bots with /use, and approve actions with buttons." },
              { icon: <SlackIcon size={19} />, name: "Slack", body: "Team bots in channels and DMs. Bind a bot to a channel, approve in the thread." },
            ].map((s, i) => (
              <motion.div key={s.name} {...reveal} transition={{ ...reveal.transition, delay: i * 0.05 }} className="group p-8 transition-colors hover:bg-card">
                <span className="avatar-shape flex h-12 w-12 items-center justify-center bg-secondary shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_0_0_1px_var(--border-strong)] transition-colors group-hover:bg-primary group-hover:text-primary-foreground">{s.icon}</span>
                <h3 className="mt-6 text-[19px] font-semibold tracking-[-0.03em]">{s.name}</h3>
                <p className="mt-1.5 text-[14.5px] leading-[1.6] text-muted-foreground">{s.body}</p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* architecture */}
        <section id="architecture" className="relative border-b border-border">
          <div className="grid lg:grid-cols-2">
            <div className="relative lg:border-r lg:border-border">
              <SectionHead eyebrow="Architecture" title={<>Thin clients. <span className="text-muted-foreground">A thick, durable server.</span></>} />
              <ul className="space-y-0 px-6 pb-16 sm:px-12">
                {[
                  "One Durable Object per bot holds its transcript, inbox, runs, memory and routines",
                  "Runs execute on Cloudflare Workflows or Temporal",
                  "Per-account computer on Cloudflare Containers, snapshotted to sleep",
                  "Bring your own OpenRouter key: pick any model per bot, pay providers directly",
                  "D1 for accounts, skills and connectors · R2 for files",
                ].map((t) => (
                  <li key={t} className="flex gap-3 border-t border-border py-3.5 text-[15px] text-foreground-2 first:border-t-0">
                    <Check size={16} className="mt-0.5 shrink-0" /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <motion.div {...reveal} className="p-6 font-mono text-[12.5px] sm:p-12">
              <div className="grid grid-cols-4 gap-2 text-center">
                {["Web", "CLI", "Telegram", "Slack"].map((s) => (
                  <div key={s} className="rounded-full py-2 shadow-[inset_0_0_0_1px_var(--border-strong)]">{s}</div>
                ))}
              </div>
              <div className="my-3 text-center text-[11px] text-muted-foreground uppercase">↓ one tool: send message ↓</div>
              <div className="rounded-[16px] bg-card p-4 text-center shadow-[inset_0_0_0_1px_var(--border-strong)]">
                <div className="font-sans text-[15px] font-semibold">App server · Worker</div>
                <div className="mt-0.5 text-muted-foreground">auth · REST · realtime hub · connectors</div>
              </div>
              <div className="my-3 text-center text-muted-foreground">↓</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-[16px] bg-primary p-4 text-primary-foreground">
                  <div className="font-sans text-[15px] font-semibold">BotAgent DO</div>
                  <div className="mt-0.5 opacity-70">router · inbox · memory · routines</div>
                </div>
                <div className="rounded-[16px] bg-card p-4 shadow-[inset_0_0_0_1px_var(--border-strong)]">
                  <div className="font-sans text-[15px] font-semibold">Run engine</div>
                  <div className="mt-0.5 text-muted-foreground">Workflows | Temporal</div>
                </div>
              </div>
              <div className="my-3 text-center text-[11px] text-muted-foreground uppercase">↓ harness: model ⇄ tools · Auto Review ↓</div>
              <div className="grid grid-cols-3 gap-2 text-center">
                {["Computer", "OpenRouter", "D1 · R2"].map((s) => (
                  <div key={s} className="rounded-full py-2 shadow-[inset_0_0_0_1px_var(--border-strong)]">{s}</div>
                ))}
              </div>
            </motion.div>
          </div>
        </section>

        {/* wakes strip */}
        <section className="relative border-b border-border px-6 py-10 sm:px-12">
          {corners}
          <motion.div {...reveal} className="flex flex-wrap items-center gap-2">
            <Eyebrow className="mr-3">Wakes on</Eyebrow>
            {[
              [<MessageCircle size={14} key="a" />, "Your messages"],
              [<Clock size={14} key="b" />, "Schedules"],
              [<Webhook size={14} key="c" />, "Webhooks"],
              [<Bot size={14} key="d" />, "Other bots"],
              [<ShieldCheck size={14} key="e" />, "Your approvals"],
            ].map(([icon, label]) => (
              <span key={label as string} className="inline-flex h-9 items-center gap-2 rounded-full px-4 text-[14px] text-foreground-2 shadow-[inset_0_0_0_1px_var(--border-strong)]">
                {icon}
                {label}
              </span>
            ))}
          </motion.div>
        </section>

        {/* CTA */}
        <section className="relative overflow-hidden border-b border-border px-6 py-28 text-center sm:px-12">
          {corners}
          <div className="pointer-events-none absolute inset-0 grid-bg [mask-image:radial-gradient(60%_70%_at_50%_100%,#000_10%,transparent_75%)]" />
          <div className="pointer-events-none absolute bottom-[-40%] left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-[var(--foreground)] opacity-[0.08] blur-[100px]" />
          <motion.div {...reveal} className="relative mx-auto max-w-3xl">
            <Eyebrow>Your first bot is ready</Eyebrow>
            <h2 className="mt-5 text-[44px] leading-[1] font-semibold tracking-[-0.06em] sm:text-[72px]">
              Give it a job. <span className="text-gradient">Close the laptop.</span>
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-[18px] text-muted-foreground">Primary is waiting the moment you sign up. It already knows how to use its computer.</p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <LiquidButton to={cta} shimmer className="btn-primary h-12 px-6 text-[15px]">
                Get started <ArrowRight size={17} strokeWidth={2.2} />
              </LiquidButton>
              <InstallPill />
            </div>
          </motion.div>
        </section>

        {/* footer */}
        <footer className="relative">
          <div className="grid gap-10 px-6 py-14 sm:grid-cols-2 sm:px-12 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2.5"><Logo size={24} /><span className="text-[16px] font-semibold tracking-[-0.04em]">shipwith</span></div>
              <p className="mt-4 max-w-[30ch] text-[14px] text-muted-foreground">The always-on agent. It works while you don't.</p>
            </div>
            {[
              ["Product", [["#schedule", "Schedule"], ["#how", "How it works"], ["#features", "Features"], ["#architecture", "Architecture"]]],
              ["Surfaces", [["/app", "Web app"], ["#surfaces", "Terminal"], ["#surfaces", "Telegram"], ["#surfaces", "Slack"]]],
              ["Resources", [["https://github.com/husam-07/drake", "Source"], ["/login", "Log in"], ["/signup", "Sign up"], ["/privacy", "Privacy"], ["/terms", "Terms"]]],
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
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border px-6 py-5 text-[13px] text-muted-foreground sm:px-12">
            <span className="inline-flex items-center gap-2 text-foreground-2">
              <span className="h-2 w-2 rounded-full bg-[var(--foreground)] shadow-[0_0_8px_var(--foreground)]" /> All bots always on
            </span>
            <span>© 2026 shipwith</span>
            <button onClick={toggleTheme} className="btn btn-secondary btn-icon ml-auto h-8 w-8" aria-label="Toggle appearance" title="Toggle appearance">
              {dark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}
