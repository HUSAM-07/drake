import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Logo } from "../components/ui";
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
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <Logo size={28} />
            <span className="text-lg font-semibold tracking-tight">Drake</span>
          </Link>
          <h1 className="mt-10 text-[28px] leading-tight font-semibold tracking-tight">{mode === "signup" ? "Hire your first bot" : "Welcome back"}</h1>
          <p className="mt-2 text-sm text-muted">{mode === "signup" ? "It gets its own computer, memory and schedule. Free while you try it." : "Your bots kept working while you were away."}</p>
          <form onSubmit={submit} className="mt-8 space-y-3">
            {mode === "signup" && <input className="input h-11" placeholder="Your name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
            <input className="input h-11" type="email" placeholder="Email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input className="input h-11" type="password" placeholder="Password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            {error && <p className="text-sm text-err">{error}</p>}
            <button className="btn btn-primary h-11 w-full" disabled={busy}>
              {busy ? "One moment…" : mode === "signup" ? "Create account" : "Log in"}
            </button>
          </form>
          <p className="mt-6 text-sm text-muted">
            {mode === "signup" ? "Already have an account? " : "New to Drake? "}
            <Link className="font-medium text-text underline underline-offset-4" to={mode === "signup" ? `/login${location.search}` : `/signup${location.search}`}>
              {mode === "signup" ? "Log in" : "Create an account"}
            </Link>
          </p>
        </div>
      </div>
      <div className="relative hidden overflow-hidden border-l border-line bg-bg-2 lg:block">
        <div className="grain absolute inset-0 opacity-60" />
        <div className="absolute inset-0" style={{ background: "radial-gradient(60% 50% at 70% 30%, var(--accent-soft), transparent 70%)" }} />
        <div className="relative flex h-full flex-col justify-end p-12">
          <blockquote className="font-serif text-[40px] leading-[1.05] tracking-tight">
            An agent should be <em className="text-accent">persistent</em>. It should have its own computer, and it should tell you only what matters.
          </blockquote>
          <p className="mt-4 text-sm text-muted">The idea Drake is built on.</p>
        </div>
      </div>
    </div>
  );
}
