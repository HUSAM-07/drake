import { motion } from "motion/react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Avatar, LiquidButton, Logo } from "../components/ui";
import { api, ApiError, setToken } from "../lib/api";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match.",
  email_taken: "There's already an account with that email. Log in instead.",
  password_too_short: "Use at least 8 characters.",
  invalid_email: "That doesn't look like an email address.",
};

export function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r =
        mode === "signup"
          ? await api.signup({ ...form, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
          : await api.login({ email: form.email, password: form.password });
      setToken(r.token);
      navigate(params.get("next") ?? "/app", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? MESSAGES[err.code] ?? err.detail ?? err.code : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative isolate flex min-h-full items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-bg">
        <motion.div animate={{ x: [0, 40, 0], y: [0, -30, 0] }} transition={{ duration: 20, repeat: Infinity, ease: "easeInOut" }} className="absolute top-[-15%] left-[-10%] h-[620px] w-[620px] rounded-full bg-[#ff9500] opacity-50 blur-[110px]" />
        <motion.div animate={{ x: [0, -40, 0], y: [0, 30, 0] }} transition={{ duration: 24, repeat: Infinity, ease: "easeInOut" }} className="absolute right-[-12%] bottom-[-15%] h-[680px] w-[680px] rounded-full bg-[#007aff] opacity-45 blur-[120px]" />
        <motion.div animate={{ x: [0, 30, 0], y: [0, 40, 0] }} transition={{ duration: 28, repeat: Infinity, ease: "easeInOut" }} className="absolute top-[30%] left-[40%] h-[420px] w-[420px] rounded-full bg-[#af52de] opacity-35 blur-[110px]" />
      </div>

      <motion.div initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 24 }} className="w-full max-w-[420px]">
        <div className="glass glass-strong rounded-[40px] px-7 pt-9 pb-7 sm:px-9">
          <div className="relative flex flex-col items-center text-center">
            <Link to="/">
              <motion.span whileHover={{ rotate: -6, scale: 1.06 }} transition={{ type: "spring", stiffness: 400, damping: 14 }} className="inline-block drop-shadow-[0_14px_24px_rgb(255_120_0/0.35)]">
                <Logo size={72} />
              </motion.span>
            </Link>
            <h1 className="mt-6 text-[28px] leading-[34px] font-bold tracking-[-0.03em]">{mode === "signup" ? "Hire your first bot" : "Sign in to Drake"}</h1>
            <p className="mt-2 text-[15px] text-muted">{mode === "signup" ? "It gets its own computer, memory and schedule." : "Your bots kept working while you were away."}</p>
          </div>
          <form onSubmit={submit} className="relative mt-8">
            <div className="grouped bg-surface-2">
              {mode === "signup" && (
                <input className="h-12 w-full bg-transparent px-4 text-[17px] tracking-[-0.02em] outline-none placeholder:text-faint" placeholder="Name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              )}
              <input className="h-12 w-full bg-transparent px-4 text-[17px] tracking-[-0.02em] outline-none placeholder:text-faint" type="email" placeholder="Email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <input className="h-12 w-full bg-transparent px-4 text-[17px] tracking-[-0.02em] outline-none placeholder:text-faint" type="password" placeholder="Password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            {error && (
              <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-3 px-1 text-[14px] text-red">
                {error}
              </motion.p>
            )}
            <LiquidButton type="submit" disabled={busy} className="btn-primary mt-5 h-[50px] w-full text-[17px]">
              {busy ? "One moment…" : mode === "signup" ? "Create Account" : "Continue"}
            </LiquidButton>
          </form>
          <p className="relative mt-6 text-center text-[15px] text-muted">
            {mode === "signup" ? "Already have an account? " : "New to Drake? "}
            <Link className="font-semibold text-blue hover:underline" to={mode === "signup" ? `/login${location.search}` : `/signup${location.search}`}>
              {mode === "signup" ? "Sign in" : "Create one"}
            </Link>
          </p>
        </div>
        <div className="mt-6 flex items-center justify-center gap-2 text-[13px] text-text-2">
          <span className="flex -space-x-2">
            {[["🐉", "#ff9500"], ["🦉", "#af52de"], ["🦖", "#34c759"]].map(([e, c]) => (
              <span key={e} className="rounded-full ring-2 ring-bg"><Avatar emoji={e} color={c} size={24} /></span>
            ))}
          </span>
          Your Primary bot is ready the moment you sign up.
        </div>
      </motion.div>
    </div>
  );
}
