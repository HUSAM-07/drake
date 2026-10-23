import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Avatar, LiquidButton, Logo } from "../components/ui";
import { api, ApiError, setToken } from "../lib/api";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match.",
  email_taken: "There's already an account with that email. Log in instead.",
  password_too_short: "Use at least 8 characters.",
  invalid_email: "That doesn't look like an email address.",
  // Back from Google / Apple (/login#error=…)
  denied: "Sign-in was cancelled.",
  expired: "That sign-in timed out or was started in another browser. Try again.",
  unverified_email: "Verify your email with that provider first, then try again.",
  no_email: "shipwith needs an email address to set up your account.",
  unavailable: "That sign-in option isn't set up on this server.",
  failed: "Couldn't sign you in. Try again.",
  invalid_code: "That sign-in expired. Try again.",
};

/** Same-origin paths only: "next" can arrive in a crafted link. */
const safeNext = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : null);

function AppleLogo() {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden className="-mt-[3px]">
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [providers, setProviders] = useState({ google: false, apple: false });

  useEffect(() => {
    api.providers().then(setProviders, () => {});
  }, []);

  // Back from Google / Apple: /login#code=… (or #error=…). Trade the one-time code for a session.
  useEffect(() => {
    const h = new URLSearchParams(location.hash.slice(1));
    const code = h.get("code");
    const err = h.get("error");
    if (!code && !err) return;
    history.replaceState(null, "", location.pathname + location.search);
    if (err) return setError(MESSAGES[err] ?? MESSAGES.failed);
    setBusy(true);
    api
      .exchange(code!)
      .then((r) => {
        setToken(r.token);
        navigate(safeNext(h.get("next")) ?? (r.created ? "/app/connect" : "/app"), { replace: true });
      })
      .catch((e) => {
        setError(e instanceof ApiError ? MESSAGES[e.code] ?? MESSAGES.failed : "Couldn't reach the server.");
        setBusy(false);
      });
  }, [navigate]);

  const startUrl = (p: "google" | "apple") => {
    const q = new URLSearchParams({ from: mode === "signup" ? "/signup" : "/login", tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
    const next = safeNext(params.get("next"));
    if (next) q.set("next", next);
    return `/api/auth/${p}/start?${q}`;
  };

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
      // New accounts start by connecting an OpenRouter key; bots can't run without one.
      navigate(safeNext(params.get("next")) ?? (mode === "signup" ? "/app/connect" : "/app"), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? MESSAGES[err.code] ?? err.detail ?? err.code : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative isolate flex min-h-full items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-bg">
        <div className="grid-bg absolute inset-0 [mask-image:radial-gradient(60%_60%_at_50%_45%,#000_20%,transparent_80%)]" />
        <motion.div animate={{ x: [0, 40, 0], y: [0, -30, 0] }} transition={{ duration: 20, repeat: Infinity, ease: "easeInOut" }} className="absolute top-[8%] left-[18%] h-[420px] w-[420px] rounded-full bg-[var(--text)] opacity-[0.09] blur-[100px]" />
        <motion.div animate={{ x: [0, -40, 0], y: [0, 30, 0] }} transition={{ duration: 24, repeat: Infinity, ease: "easeInOut" }} className="absolute right-[14%] bottom-[6%] h-[460px] w-[460px] rounded-full bg-[var(--text)] opacity-[0.07] blur-[110px]" />
        {/* Something for the glass to refract: a few drifting solid shapes. */}
        <motion.div animate={{ y: [0, -24, 0], rotate: [0, 8, 0] }} transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }} className="avatar-shape absolute top-[22%] left-[calc(50%-250px)] h-28 w-28 bg-[var(--text)] opacity-90" />
        <motion.div animate={{ y: [0, 20, 0] }} transition={{ duration: 11, repeat: Infinity, ease: "easeInOut" }} className="absolute right-[calc(50%-260px)] bottom-[24%] h-20 w-20 rounded-full border-[10px] border-[var(--text)] opacity-80" />
      </div>

      <motion.div initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 24 }} className="w-full max-w-[420px]">
        <div className="glass glass-strong rounded-[40px] px-7 pt-9 pb-7 sm:px-9">
          <div className="relative flex flex-col items-center text-center">
            <Link to="/">
              <motion.span whileHover={{ rotate: -6, scale: 1.06 }} transition={{ type: "spring", stiffness: 400, damping: 14 }} className="inline-block drop-shadow-[0_14px_30px_rgb(255_255_255/0.18)]">
                <Logo size={72} />
              </motion.span>
            </Link>
            <h1 className="mt-6 text-[28px] leading-[34px] font-semibold tracking-[-0.045em]">{mode === "signup" ? "Hire your first bot" : "Sign in to shipwith"}</h1>
            <p className="mt-2 text-[15px] text-muted">{mode === "signup" ? "It gets its own computer, memory and schedule." : "Your bots kept working while you were away."}</p>
          </div>
          {(providers.apple || providers.google) && (
            <div className="relative mt-8 flex flex-col gap-3">
              {providers.apple && (
                <LiquidButton to={startUrl("apple")} reloadDocument className="btn-primary h-[50px] w-full text-[17px]">
                  <AppleLogo />
                  Continue with Apple
                </LiquidButton>
              )}
              {providers.google && (
                <LiquidButton to={startUrl("google")} reloadDocument className="btn-glass h-[50px] w-full text-[17px]">
                  <GoogleLogo />
                  Continue with Google
                </LiquidButton>
              )}
              <div className="mt-3 flex items-center gap-3 text-[13px] text-faint" aria-hidden>
                <span className="h-px flex-1 bg-[var(--line)]" />
                or
                <span className="h-px flex-1 bg-[var(--line)]" />
              </div>
            </div>
          )}
          <form onSubmit={submit} className={`relative ${providers.apple || providers.google ? "mt-3" : "mt-8"}`}>
            <div className="grouped bg-surface-2 shadow-[inset_0_0_0_1px_var(--line)]">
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
            {mode === "signup" ? "Already have an account? " : "New to shipwith? "}
            <Link className="font-medium text-text underline decoration-[var(--faint)] underline-offset-4 hover:decoration-[var(--text)]" to={mode === "signup" ? `/login${location.search}` : `/signup${location.search}`}>
              {mode === "signup" ? "Sign in" : "Create one"}
            </Link>
          </p>
        </div>
        <div className="mt-6 flex items-center justify-center gap-2 text-[13px] text-text-2">
          <span className="flex -space-x-2">
            {["⛵", "🦉", "🦖"].map((e) => (
              <span key={e} className="rounded-full ring-2 ring-[var(--bg)]"><Avatar emoji={e} size={24} /></span>
            ))}
          </span>
          Your Primary bot is ready the moment you sign up.
        </div>
      </motion.div>
    </div>
  );
}
