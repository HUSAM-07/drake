import { ArrowRight, Bell, Bot, Brain, Check, Clock, Copy, Cpu, Globe, MessageCircle, Repeat, Send, ShieldCheck, Terminal, Users, Webhook, X, Zap } from "lucide-react";
import { motion } from "motion/react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { getToken } from "../lib/api";
import { DRAKE_MEME, DrakePosting } from "../components/AsciiDrake";
import { Avatar, GithubIcon, LiquidButton, Logo, SlackIcon } from "../components/ui";

const spring = { type: "spring" as const, stiffness: 260, damping: 30 };
const reveal = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { type: "spring" as const, stiffness: 120, damping: 22 },
};

function InstallPill({ light }: { light?: boolean }) {
  const [copied, setCopied] = useState(false);
  const cmd = "npm i -g drake-cli";
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      onClick={() => navigator.clipboard?.writeText(cmd).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
      className={`${light ? "glass-clear" : "btn-glass"} inline-flex h-12 items-center gap-3 rounded-full px-5 font-mono text-[14px]`}
    >
      <span className="opacity-50">$</span> {cmd}
      {copied ? <Check size={15} className="text-green" /> : <Copy size={15} className="opacity-60" />}
    </motion.button>
  );
}

/** App-icon style squircle with a gradient body and glass highlight. */
function AppIcon({ from, to, children, size = 52 }: { from: string; to: string; children: ReactNode; size?: number }) {
  return (
    <span
      className="avatar-shape relative inline-flex shrink-0 items-center justify-center text-white"
      style={{ width: size, height: size, background: `linear-gradient(180deg, ${from}, ${to})`, boxShadow: `inset 0 1px 0 rgb(255 255 255 / .45), inset 0 -2px 8px rgb(0 0 0 / .12), 0 10px 24px -12px ${to}` }}
    >
      {children}
    </span>
  );
}

// A faithful, static miniature of the real app UI, presented on Clear glass.
function ProductShot() {
  const row = (e: string, n: string, s: string, c: string, st: string, active = false) => (
    <div key={n} className={`flex items-center gap-2.5 rounded-[12px] px-2 py-1.5 ${active ? "bg-white/80 shadow-sm dark:bg-white/12" : ""}`}>
      <Avatar emoji={e} color={c} size={26} status={(st || undefined) as any} />
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold">{n}</span>
        <span className={`block truncate text-[11px] ${st === "working" ? "text-blue" : st === "waiting" ? "text-orange" : "text-muted"}`}>{s}</span>
      </span>
    </div>
  );
  return (
    <div className="glass overflow-hidden rounded-[var(--radius-2xl)] p-2 text-left text-text">
      <div className="relative grid grid-cols-[220px_1fr] gap-2 max-sm:grid-cols-1">
        <div className="glass space-y-0.5 rounded-[26px] p-2.5 max-sm:hidden">
          <div className="mb-2 flex items-center gap-2 px-1 pt-1 text-[14px] font-bold tracking-tight"><Logo size={22} /> Drake</div>
          {row("🐉", "Primary", "Briefing sent", "#ff9500", "", true)}
          {row("🦉", "Researcher", "Using web_fetch…", "#af52de", "working")}
          {row("🦖", "Engineer", "Waiting for you", "#34c759", "waiting")}
          {row("🐝", "Inbox Triage", "Nothing urgent", "#ffcc00", "")}
        </div>
        <div className="relative flex min-h-[400px] flex-col rounded-[26px] bg-bg-2/70">
          <div className="flex items-center gap-2 p-3">
            <span className="glass flex items-center gap-2 rounded-full py-1 pr-3 pl-1">
              <Avatar emoji="🐉" color="#ff9500" size={24} />
              <span className="relative text-[12.5px] font-semibold">Primary</span>
            </span>
          </div>
          <div className="flex-1 space-y-3 px-4 pb-3 text-[12.5px]">
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 py-0.5 pr-2.5 pl-0.5 text-[11px]">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-orange text-white"><Clock size={9} strokeWidth={3} /></span>
                <b>Routine fired</b> <span className="text-muted">Morning briefing · 8:00</span>
              </span>
            </div>
            <div className="flex gap-2.5">
              <Avatar emoji="🐉" color="#ff9500" size={24} />
              <div className="min-w-0">
                <div className="mb-1 flex items-center gap-1.5 text-[11px]"><b>Primary</b><span className="rounded-full bg-accent-soft px-1.5 text-[10px] font-semibold text-blue">Sent to you</span></div>
                <div className="bubble-them px-3 py-2 text-[12.5px] leading-snug">Good morning. Your 10:00 moved to 10:30, last night's deploy is green, and the Q3 doc has 4 comments waiting on you.</div>
              </div>
            </div>
            <div className="flex justify-end"><div className="bubble-me px-3 py-2">Ship the fix to staging</div></div>
            <div className="squircle ml-8 overflow-hidden rounded-[20px] bg-surface p-3 shadow-[0_0_0_0.5px_var(--line-2),0_10px_24px_-12px_rgb(0_0_0/0.25)]">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange text-white"><Bell size={12} strokeWidth={2.6} /></span>
                <b className="text-[12.5px]">Allow Engineer to run a command?</b>
              </div>
              <div className="mt-2 rounded-[10px] bg-surface-2 px-2.5 py-1.5 font-mono text-[11px]">wrangler deploy --env staging</div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11.5px] font-semibold">
                <span className="rounded-full bg-surface-2 py-1.5 text-center">Don't Allow</span>
                <span className="rounded-full bg-blue py-1.5 text-center text-white">Allow</span>
              </div>
            </div>
          </div>
          <div className="glass m-3 mt-0 flex items-center rounded-full py-1 pr-1 pl-4 text-[12.5px] text-faint">
            <span className="relative flex-1">Message Primary</span>
            <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-blue text-white"><ArrowRight size={14} className="-rotate-90" strokeWidth={3} /></span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Notification({ icon, app, title, body, time, className = "", delay = 0 }: { icon: ReactNode; app: string; title: string; body: string; time: string; className?: string; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -16, scale: 0.92 }}
      animate={{ opacity: 1, y: [0, -6, 0], scale: 1 }}
      transition={{ opacity: { delay, duration: 0.6 }, scale: { delay, ...spring }, y: { delay: delay + 0.6, duration: 6, repeat: Infinity, ease: "easeInOut" } }}
      className={`glass lens absolute w-[300px] rounded-[26px] p-3 text-text ${className}`}
    >
      <div className="relative flex gap-3">
        {icon}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-[12px] font-medium text-muted">
            <span>{app}</span>
            <span>{time}</span>
          </div>
          <div className="text-[14px] leading-tight font-semibold">{title}</div>
          <div className="text-[13px] leading-snug opacity-90">{body}</div>
        </div>
      </div>
    </motion.div>
  );
}

const STEPS = [
  { n: "1", title: "Something wakes it", icon: <Bell size={20} strokeWidth={2.4} />, from: "#ffb340", to: "#ff9500", body: "A message from you, a routine on its schedule, a webhook, or a teammate bot. Every wake lands in the bot's inbox." },
  { n: "2", title: "The router decides", icon: <Repeat size={20} strokeWidth={2.4} />, from: "#7a78ff", to: "#5856d6", body: "Duplicates are dropped, humans jump the queue, and bursts merge into one turn. Background noise goes to a cheap model first." },
  { n: "3", title: "It works, durably", icon: <Cpu size={20} strokeWidth={2.4} />, from: "#40a9ff", to: "#007aff", body: "Each turn is a durable workflow on Temporal or Cloudflare Workflows. It survives crashes and deploys, and can wait hours for you." },
  { n: "4", title: "It reaches you, once", icon: <Send size={20} strokeWidth={2.4} />, from: "#5be37d", to: "#34c759", body: "Background work stays quiet. When there's something worth your time, one message lands wherever you are." },
];

function Tile({ className = "", title, body, icon, children, from, to }: { className?: string; title: string; body: string; icon: ReactNode; children?: ReactNode; from: string; to: string }) {
  return (
    <motion.div {...reveal} className={`squircle flex flex-col overflow-hidden rounded-[var(--radius-2xl)] bg-surface p-7 shadow-[0_0_0_0.5px_var(--line),0_20px_50px_-30px_rgb(0_0_0/0.35)] ${className}`}>
      <AppIcon from={from} to={to} size={46}>{icon}</AppIcon>
      <h3 className="mt-5 text-[24px] leading-[1.15] font-bold tracking-[-0.03em]">{title}</h3>
      <p className="mt-2 text-[17px] leading-[1.45] tracking-[-0.015em] text-muted">{body}</p>
      {children && <div className="mt-6 flex-1">{children}</div>}
    </motion.div>
  );
}

export function Landing() {
  const authed = !!getToken();
  return (
    <div className="min-h-full overflow-x-hidden bg-bg">
      {/* floating glass nav capsule */}
      <div className="fixed inset-x-0 top-3 z-40 flex justify-center px-3">
        <nav className="glass lens flex h-14 w-full max-w-[880px] items-center gap-5 rounded-full pr-2 pl-4">
          <Link to="/" className="relative flex items-center gap-2.5">
            <Logo size={30} />
            <span className="text-[18px] font-bold tracking-[-0.03em]">Drake</span>
          </Link>
          <div className="relative hidden items-center gap-6 text-[14px] font-medium text-text-2 md:flex">
            <a href="#how" className="hover:text-text">How it works</a>
            <a href="#features" className="hover:text-text">Features</a>
            <a href="#surfaces" className="hover:text-text">Surfaces</a>
            <a href="#architecture" className="hover:text-text">Architecture</a>
          </div>
          <div className="relative ml-auto flex items-center gap-1.5">
            {authed ? (
              <Link to="/app" className="btn btn-primary h-10 px-5">Open Drake</Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost h-10 max-sm:hidden">Log in</Link>
                <Link to="/signup" className="btn btn-primary h-10 px-5">Get started</Link>
              </>
            )}
          </div>
        </nav>
      </div>

      {/* hero over a vivid aurora (the "media" that Clear glass sits on) */}
      <header className="relative isolate overflow-hidden pt-32 pb-24">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <motion.div animate={{ x: [0, 40, -20, 0], y: [0, -30, 20, 0] }} transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }} className="absolute top-[-10%] left-[-8%] h-[620px] w-[620px] rounded-full bg-[#ff9500] opacity-55 blur-[110px] dark:opacity-45" />
          <motion.div animate={{ x: [0, -50, 30, 0], y: [0, 40, -10, 0] }} transition={{ duration: 26, repeat: Infinity, ease: "easeInOut" }} className="absolute top-[5%] right-[-10%] h-[680px] w-[680px] rounded-full bg-[#007aff] opacity-45 blur-[120px] dark:opacity-45" />
          <motion.div animate={{ x: [0, 30, -40, 0], y: [0, 20, 40, 0] }} transition={{ duration: 30, repeat: Infinity, ease: "easeInOut" }} className="absolute top-[38%] left-[22%] h-[560px] w-[560px] rounded-full bg-[#af52de] opacity-40 blur-[120px] dark:opacity-40" />
          <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-b from-transparent to-bg" />
        </div>

        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-5 lg:grid-cols-[0.88fr_1.12fr] lg:gap-4">
          <div className="min-w-0 text-center lg:text-left">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="inline-flex">
              <span className="glass inline-flex items-center gap-2.5 rounded-full py-1.5 pr-4 pl-2 font-mono text-[13px]">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inset-0 animate-ping rounded-full bg-green opacity-60" />
                  <span className="relative h-2.5 w-2.5 rounded-full bg-green" />
                </span>
                <span className="relative">drake --status</span>
                <span className="relative font-sans font-semibold text-green">always on</span>
              </span>
            </motion.div>
            <motion.h1
              initial={{ opacity: 0, y: 20, filter: "blur(8px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ ...spring, delay: 0.05 }}
              className="mt-7 text-[50px] leading-[1.0] font-bold tracking-[-0.045em] sm:text-[84px]"
            >
              Meet Drake,
              <br />
              the{" "}
              <span className="bg-gradient-to-b from-[#ffb340] via-[#ff7a1a] to-[#ff3b30] bg-clip-text pr-2 font-serif font-normal tracking-[-0.03em] text-transparent italic">always&#8209;on</span>
              <br />
              agent.
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.12 }} className="mx-auto mt-7 max-w-[560px] text-[21px] leading-[1.4] font-medium tracking-[-0.02em] sm:text-[24px] lg:mx-0">
              It works nights, skips lunch, and only bugs you when it actually matters.{" "}
              <span className="text-muted">Your coffee machine could never.</span>
            </motion.p>
            <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.16 }} className="mx-auto mt-4 max-w-[540px] text-[17px] leading-[1.5] tracking-[-0.015em] text-text-2 lg:mx-0">
              Its own computer, its own memory, its own schedule. Give it a job, close the laptop, and hear back on the web, in your terminal, on Telegram or in Slack.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.2 }} className="mt-9 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <Link to={authed ? "/app" : "/signup"}>
                <LiquidButton shimmer className="btn-primary h-12 px-7 text-[17px]">
                  Wake Drake up <ArrowRight size={18} strokeWidth={2.6} />
                </LiquidButton>
              </Link>
              <InstallPill />
            </motion.div>
          </div>

          <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: 0.1 }} className="order-first flex min-w-0 flex-col items-center lg:order-none">
            <DrakePosting nah={DRAKE_MEME.nah} yeah={DRAKE_MEME.yeah} />
            <div className="glass mt-5 inline-flex max-w-full min-w-0 items-center gap-2 overflow-hidden rounded-full px-4 py-2 font-mono text-[12px] whitespace-nowrap sm:text-[13.5px]">
              <span className="relative text-green">drake@cloud</span>
              <span className="relative hidden text-muted sm:inline">~ %</span>
              <span className="relative">uptime</span>
              <span className="relative text-muted">→</span>
              <span className="relative min-w-0 truncate text-orange">24/7 · 0 naps · started from the bottom</span>
              <span className="cursor-blink relative inline-block h-[1.1em] w-[0.55em] bg-orange" />
            </div>
          </motion.div>
        </div>

        <div className="relative mx-auto mt-24 max-w-[1040px] px-5">
          <motion.div initial={{ opacity: 0, y: 40, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 90, damping: 20, delay: 0.25 }}>
            <ProductShot />
          </motion.div>
          <Notification
            className="-top-10 -left-12 hidden lg:block"
            delay={0.9}
            app="TELEGRAM"
            time="now"
            title="🦖 Engineer"
            body="Staging deploy is green. 14/14 checks passed."
            icon={<AppIcon from="#5ac8fa" to="#229ed9" size={38}><Send size={18} strokeWidth={2.4} /></AppIcon>}
          />
          <Notification
            className="-right-10 -bottom-8 hidden lg:block"
            delay={1.3}
            app="SLACK · #launch"
            time="2m ago"
            title="🦉 Researcher"
            body="Brief is ready: 3 sources, 2 risks, 1 recommendation."
            icon={<AppIcon from="#7a2a6e" to="#4a154b" size={38}><SlackIcon size={18} /></AppIcon>}
          />
        </div>
      </header>

      {/* wakes strip */}
      <section className="mx-auto max-w-5xl px-5 pb-6">
        <motion.div {...reveal} className="flex flex-wrap items-center justify-center gap-2">
          <span className="mr-2 text-[13px] font-semibold tracking-[0.06em] text-muted uppercase">Wakes on</span>
          {[
            [<MessageCircle size={15} key="a" />, "Your messages", "var(--sys-blue)"],
            [<Clock size={15} key="b" />, "Schedules", "var(--sys-orange)"],
            [<Webhook size={15} key="c" />, "Webhooks", "var(--sys-indigo)"],
            [<Bot size={15} key="d" />, "Other bots", "var(--sys-purple)"],
            [<ShieldCheck size={15} key="e" />, "Your approvals", "var(--sys-green)"],
          ].map(([icon, label, tint]) => (
            <span key={label as string} className="inline-flex items-center gap-2 rounded-full bg-surface py-1.5 pr-4 pl-1.5 text-[15px] font-medium shadow-[0_0_0_0.5px_var(--line)]">
              <span className="flex h-7 w-7 items-center justify-center rounded-full text-white" style={{ background: tint as string }}>{icon}</span>
              {label}
            </span>
          ))}
        </motion.div>
      </section>

      {/* how it works */}
      <section id="how" className="mx-auto max-w-6xl px-5 py-24">
        <motion.div {...reveal} className="max-w-3xl">
          <h2 className="text-[40px] leading-[1.05] font-bold tracking-[-0.04em] sm:text-[56px]">
            Asleep when idle.
            <br />
            <span className="text-muted">Relentless when there's work.</span>
          </h2>
        </motion.div>
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <motion.div key={s.n} {...reveal} transition={{ ...reveal.transition, delay: i * 0.06 }} className="squircle rounded-[var(--radius-2xl)] bg-surface p-6 shadow-[0_0_0_0.5px_var(--line),0_20px_50px_-30px_rgb(0_0_0/0.35)]">
              <div className="flex items-center justify-between">
                <AppIcon from={s.from} to={s.to} size={44}>{s.icon}</AppIcon>
                <span className="text-[44px] leading-none font-bold tracking-[-0.05em] text-faint">{s.n}</span>
              </div>
              <h3 className="mt-8 text-[20px] font-bold tracking-[-0.025em]">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-[1.5] tracking-[-0.01em] text-muted">{s.body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* features */}
      <section id="features" className="mx-auto max-w-6xl px-5 pb-24">
        <div className="grid gap-4 md:grid-cols-6">
          <Tile className="md:col-span-4" from="#3a3a3c" to="#1c1c1e" icon={<Terminal size={22} strokeWidth={2.4} />} title="Its own computer" body="A persistent Linux machine per account, shared by your bots: terminal, files and browser. It sleeps when idle and wakes on the next task, right where it left off.">
            <pre className="rounded-[22px] bg-[#1c1c1e] p-5 font-mono text-[13px] leading-relaxed text-[#ebebf5]">
              <span className="text-[#30d158]">$</span> git clone github.com/acme/api && cd api{"\n"}
              <span className="text-[#30d158]">$</span> npm test{"\n"}
              {"  "}<span className="text-[#30d158]">✓</span> 214 passed <span className="opacity-50">(3.1s)</span>{"\n"}
              <span className="text-[#30d158]">$</span> echo "all green" &gt; /workspace/report.md
            </pre>
          </Tile>
          <Tile className="md:col-span-2" from="#5be37d" to="#28a745" icon={<ShieldCheck size={22} strokeWidth={2.4} />} title="Auto Review" body="An independent model checks every sensitive action. Unattended approvals expire in 10 minutes.">
            <div className="flex flex-wrap gap-2 text-[14px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-full bg-green/15 px-3 py-1 text-green"><Check size={14} strokeWidth={3} /> Allow</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-orange/15 px-3 py-1 text-orange">Ask</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-red/15 px-3 py-1 text-red"><X size={14} strokeWidth={3} /> Deny</span>
            </div>
          </Tile>
          <Tile className="md:col-span-2" from="#ff6b8b" to="#ff2d55" icon={<Brain size={22} strokeWidth={2.4} />} title="Memory you can see" body="Core facts in every prompt, notes searched on demand, shared facts for the team. Every write shows up, and you can edit any of it.">
            <div className="grouped bg-surface-2 text-[14px]">
              <div className="px-4 py-2.5">Prefers concise answers <span className="text-muted">· core</span></div>
              <div className="px-4 py-2.5">Staging is on Cloudflare <span className="text-muted">· shared</span></div>
            </div>
          </Tile>
          <Tile className="md:col-span-2" from="#ffb340" to="#ff9500" icon={<Clock size={22} strokeWidth={2.4} />} title="Routines" body="Schedules in plain cron, in your timezone. Bots can set their own: “every weekday at 9, brief me.”">
            <div className="flex flex-wrap gap-1.5 font-mono text-[13px]">
              <span className="chip h-7 px-3">0 9 * * 1-5</span>
              <span className="chip h-7 px-3">@daily</span>
              <span className="chip h-7 px-3">*/30 * * * *</span>
            </div>
          </Tile>
          <Tile className="md:col-span-2" from="#d07cf0" to="#af52de" icon={<Users size={22} strokeWidth={2.4} />} title="Teams of bots" body="Named bots with jobs. They message each other, share skills, and work together in group rooms.">
            <div className="flex -space-x-2.5">
              {[["🐉", "#ff9500"], ["🦉", "#af52de"], ["🦖", "#34c759"], ["🐝", "#ffcc00"], ["🦊", "#ff3b30"]].map(([e, c]) => (
                <span key={e} className="rounded-full ring-4 ring-surface"><Avatar emoji={e} color={c} size={44} /></span>
              ))}
            </div>
          </Tile>
          <Tile className="md:col-span-3" from="#7a78ff" to="#5856d6" icon={<Zap size={22} strokeWidth={2.4} />} title="Cheapest step first" body="Prompts stay cache-stable, tools load only when needed, context compacts itself, and sub-agents start fresh. A background wake goes to a small model first and only becomes a full turn when it's worth one." />
          <Tile className="md:col-span-3" from="#40a9ff" to="#007aff" icon={<Repeat size={22} strokeWidth={2.4} />} title="Durable by default" body="The same run plan runs on Temporal or Cloudflare Workflows. Every model call and tool call is a memoised step, so retries never send a message twice." />
        </div>
      </section>

      {/* surfaces */}
      <section id="surfaces" className="relative isolate overflow-hidden py-24">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-surface-2" />
        <div className="mx-auto max-w-6xl px-5">
          <motion.div {...reveal} className="max-w-2xl">
            <h2 className="text-[40px] leading-[1.05] font-bold tracking-[-0.04em] sm:text-[56px]">One brain. Four doors.</h2>
            <p className="mt-4 text-[19px] leading-[1.45] tracking-[-0.02em] text-muted">Every surface is a thin client to one central app server. Start a task in Slack, approve it from Telegram, watch it finish in your terminal.</p>
          </motion.div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: <Globe size={26} strokeWidth={2.2} />, from: "#40a9ff", to: "#007aff", name: "Web", body: "The full app: bots, groups, approvals, memory, routines, and the computer's files." },
              { icon: <Terminal size={26} strokeWidth={2.2} />, from: "#3a3a3c", to: "#1c1c1e", name: "Terminal", body: "drake: an interactive TUI, plus scriptable send, approve and routine commands." },
              { icon: <Send size={24} strokeWidth={2.2} />, from: "#5ac8fa", to: "#229ed9", name: "Telegram", body: "Your own Telegram bot. Switch bots with /use, and approve actions with buttons." },
              { icon: <SlackIcon size={24} />, from: "#7a2a6e", to: "#4a154b", name: "Slack", body: "Team bots in channels and DMs. Bind a bot to a channel, approve in the thread." },
            ].map((s, i) => (
              <motion.div key={s.name} {...reveal} transition={{ ...reveal.transition, delay: i * 0.06 }} className="squircle rounded-[var(--radius-2xl)] bg-surface p-6 shadow-[0_0_0_0.5px_var(--line),0_20px_50px_-30px_rgb(0_0_0/0.35)]">
                <AppIcon from={s.from} to={s.to} size={60}>{s.icon}</AppIcon>
                <h3 className="mt-5 text-[20px] font-bold tracking-[-0.025em]">{s.name}</h3>
                <p className="mt-1.5 text-[15px] leading-[1.5] text-muted">{s.body}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* architecture */}
      <section id="architecture" className="mx-auto max-w-6xl px-5 py-24">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.15fr]">
          <motion.div {...reveal}>
            <h2 className="text-[40px] leading-[1.05] font-bold tracking-[-0.04em] sm:text-[52px]">
              Thin clients.
              <br />
              <span className="text-muted">A thick, durable server.</span>
            </h2>
            <ul className="mt-8 space-y-3.5 text-[17px] tracking-[-0.015em] text-text-2">
              {[
                "One Durable Object per bot holds its transcript, inbox, runs, memory and routines",
                "Runs execute on Cloudflare Workflows or Temporal",
                "Per-account computer on Cloudflare Containers, snapshotted to sleep",
                "Inference through OpenRouter: pick any model per bot",
                "D1 for accounts, skills and connectors · R2 for files",
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue text-white"><Check size={14} strokeWidth={3} /></span> {t}
                </li>
              ))}
            </ul>
          </motion.div>
          <motion.div {...reveal} className="squircle rounded-[var(--radius-2xl)] bg-surface p-5 text-[13px] shadow-[0_0_0_0.5px_var(--line),0_20px_50px_-30px_rgb(0_0_0/0.35)] sm:p-7">
            <div className="grid grid-cols-4 gap-2 text-center font-semibold">
              {["Web", "CLI", "Telegram", "Slack"].map((s) => (
                <div key={s} className="rounded-full bg-surface-2 py-2">{s}</div>
              ))}
            </div>
            <div className="my-2.5 text-center text-[12px] text-muted">↓ one tool: send message ↓</div>
            <div className="rounded-[22px] bg-surface-2 p-4 text-center">
              <div className="text-[15px] font-bold">App server · Worker</div>
              <div className="mt-0.5 text-muted">auth · REST · realtime hub · connectors</div>
            </div>
            <div className="my-2.5 text-center text-muted">↓</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[22px] bg-gradient-to-b from-[#40a9ff] to-[#007aff] p-4 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]">
                <div className="text-[15px] font-bold">BotAgent DO</div>
                <div className="mt-0.5 opacity-80">router · inbox · memory · routines</div>
              </div>
              <div className="rounded-[22px] bg-surface-2 p-4">
                <div className="text-[15px] font-bold">Run engine</div>
                <div className="mt-0.5 text-muted">Workflows | Temporal</div>
              </div>
            </div>
            <div className="my-2.5 text-center text-[12px] text-muted">↓ harness: model ⇄ tools · Auto Review ↓</div>
            <div className="grid grid-cols-3 gap-2 text-center font-semibold">
              {["Computer", "OpenRouter", "D1 · R2"].map((s) => (
                <div key={s} className="rounded-full bg-surface-2 py-2">{s}</div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* CTA on clear glass */}
      <section className="mx-auto max-w-6xl px-5 pb-24">
        <motion.div {...reveal} className="relative isolate overflow-hidden rounded-[44px] px-6 py-20 text-center sm:px-12">
          <div className="absolute inset-0 -z-20 bg-gradient-to-br from-[#ff9500] via-[#ff2d55] to-[#5856d6]" />
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: "linear" }} className="absolute top-1/2 left-1/2 -z-10 h-[900px] w-[900px] -translate-x-1/2 -translate-y-1/2 bg-[conic-gradient(from_0deg,transparent,rgb(255_255_255/0.25),transparent_30%)]" />
          <div className="mx-auto max-w-2xl">
            <h2 className="text-[40px] leading-[1.05] font-bold tracking-[-0.04em] text-white sm:text-[60px]">
              Give it a job. <span className="font-serif font-normal italic">Close the laptop.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-[19px] text-white/85">Your first bot, Primary, is ready the moment you sign up.</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link to={authed ? "/app" : "/signup"}>
                <LiquidButton shimmer className="h-12 bg-white px-7 text-[17px] text-black shadow-[0_10px_30px_-10px_rgb(0_0_0/0.5)]">
                  Get started <ArrowRight size={18} strokeWidth={2.6} />
                </LiquidButton>
              </Link>
              <InstallPill light />
            </div>
          </div>
        </motion.div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-5 py-8 text-[14px] text-muted">
          <span className="flex items-center gap-2 font-semibold text-text"><Logo size={22} /> Drake</span>
          <span>The always-on agent.</span>
          <span className="text-[12px]">ASCII hero is an affectionate caricature; Drake (the agent) isn't affiliated with Drake (the artist).</span>
          <span className="ml-auto flex items-center gap-5">
            <a href="#architecture" className="hover:text-text">Architecture</a>
            <Link to="/login" className="hover:text-text">Log in</Link>
            <a href="https://github.com/husam-07/drake" className="flex items-center gap-1.5 hover:text-text"><GithubIcon size={15} /> Source</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
