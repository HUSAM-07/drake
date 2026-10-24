// A scripted run for the Trace Waterfall demo (/trace-demo): an orchestrator plans a pricing-page
// launch and fans out to three sub-agents. demoSpans(t) is the trace as it stood t ms in.
import type { Span } from "@shipwith/core";

export const DEMO_TITLE = "Launch the new pricing page by Friday";
export const DEMO_LENGTH = 82_000;

type Spec = {
  id: string;
  parent: string | null;
  kind: Span["kind"];
  name: string;
  detail: string;
  service: string;
  at: number;
  end: number;
  cost?: number;
  tin?: number;
  tout?: number;
  input?: string;
  output?: string;
  error?: string;
};

const S: Spec[] = [
  { id: "root", parent: null, kind: "agent", name: "Orchestrator", detail: "Opus 5.5", service: "anthropic", at: 0, end: 82, input: DEMO_TITLE, output: "Pricing page on a branch, plans in HubSpot, launch post in #launch" },
  { id: "plan", parent: "root", kind: "llm", name: "Plan the launch", detail: "Opus 5.5", service: "anthropic", at: 0.3, end: 7.2, cost: 0.12, tin: 3300, tout: 820, input: DEMO_TITLE, output: "Research competitors, write the plan copy and build the page in parallel" },

  { id: "res", parent: "root", kind: "agent", name: "Researcher", detail: "Sonnet 5.5", service: "anthropic", at: 7.6, end: 37.6, input: "How do Linear and Notion price per seat, and what do G2 reviewers say?", output: "Per-seat pricing with a free tier is the norm; reviewers want clear team plans" },
  { id: "ws1", parent: "res", kind: "tool", name: "web_search", detail: "Linear pricing", service: "search", at: 9.0, end: 14.4, cost: 0.005, input: "linear.app pricing plans 2026", output: "Free, Basic $10, Business $16 per seat" },
  { id: "ws2", parent: "res", kind: "tool", name: "web_search", detail: "Notion pricing", service: "search", at: 9.3, end: 16.5, cost: 0.005, input: "notion pricing plus business enterprise", output: "Free, Plus $12, Business $18 per seat" },
  { id: "q", parent: "res", kind: "tool", name: "Query plan usage", detail: "Postgres", service: "database", at: 10.0, end: 13.5, input: "select plan, count(*) from workspaces group by plan", output: "free 1,204 · pro 312 · team 41" },
  { id: "g2", parent: "res", kind: "tool", name: "Read G2 reviews", detail: "120 pages", service: "globe", at: 14.0, end: 27.0, cost: 0.02, input: "g2.com/products/acme/reviews", output: "120 reviews, 38 mention pricing" },
  { id: "sum", parent: "res", kind: "llm", name: "Summarize findings", detail: "Gemini 3 Pro", service: "google", at: 27.5, end: 36.8, cost: 0.02, tin: 6200, tout: 1100, input: "Search results, usage by plan, 38 pricing reviews", output: "Keep a free tier, price Pro per seat, make Team the obvious upgrade" },

  { id: "wri", parent: "root", kind: "agent", name: "Writer", detail: "Sonnet 5.5", service: "anthropic", at: 11.0, end: 48.0, input: "Write the copy for the three plans", output: "Copy for Free, Pro and Team – saved in Notion" },
  { id: "bv", parent: "wri", kind: "tool", name: "Read brand voice", detail: "Notion", service: "notion", at: 12.0, end: 15.6, input: "Brand / Voice and tone", output: "2 pages, 1,840 words" },
  { id: "pf", parent: "wri", kind: "tool", name: "Read pricing frames", detail: "Figma", service: "figma", at: 12.3, end: 17.4, input: "Pricing / Plans v3", output: "3 frames, 6 text slots each" },
  { id: "dc", parent: "wri", kind: "llm", name: "Draft plan copy", detail: "Sonnet 5.5", service: "anthropic", at: 18.2, end: 41.2, cost: 0.09, tin: 9800, tout: 4100, input: "Voice guide, research summary, 3 frames with 6 slots each", output: "Free: “Start for free” · Pro: “For growing teams” · Team: “Everything, together”" },
  { id: "sd", parent: "wri", kind: "tool", name: "Save draft", detail: "Notion", service: "notion", at: 41.6, end: 45.2, input: "Launch / Pricing copy", output: "Saved, 3 sections" },

  { id: "cod", parent: "root", kind: "agent", name: "Coder", detail: "GPT-6 Sol", service: "openai", at: 16.0, end: 62.0, input: "Build the pricing page on a branch", output: "Pricing page on launch/pricing, checkout tests passing" },
  { id: "cb", parent: "cod", kind: "tool", name: "Create branch", detail: "GitHub", service: "github", at: 16.5, end: 18.6, input: "git checkout -b launch/pricing", output: "launch/pricing from main" },
  { id: "wp", parent: "cod", kind: "llm", name: "Write pricing page", detail: "GPT-6 Sol", service: "openai", at: 19.2, end: 39.2, cost: 0.16, tin: 22100, tout: 6300, input: "Figma frames, plan copy, existing checkout", output: "app/pricing/page.tsx, components/PlanCard.tsx" },
  { id: "cp", parent: "cod", kind: "tool", name: "Create prices", detail: "Stripe", service: "stripe", at: 39.6, end: 42.6, input: "3 products, monthly + yearly", output: "6 prices created" },
  { id: "rt", parent: "cod", kind: "tool", name: "Run checkout tests", detail: "GitHub", service: "github", at: 43.0, end: 51.4, input: "pnpm test checkout", error: "2 of 14 checkout tests fail – coupon codes aren't applied to seat prices" },
  { id: "fx", parent: "cod", kind: "llm", name: "Fix coupon handling", detail: "GPT-6 Sol", service: "openai", at: 51.6, end: 58.0, cost: 0.05, tin: 8400, tout: 1200, input: "Failing tests: coupon codes on seat prices", output: "Apply the coupon after the seat multiplier" },
  { id: "rt2", parent: "cod", kind: "tool", name: "Run checkout tests", detail: "GitHub", service: "github", at: 58.3, end: 61.8, input: "pnpm test checkout", output: "14 of 14 passed" },

  { id: "hs", parent: "root", kind: "tool", name: "Update plans", detail: "HubSpot", service: "hubspot", at: 63.0, end: 70.5, input: "Free, Pro, Team", output: "3 products updated" },
  { id: "sl", parent: "root", kind: "tool", name: "Post to #launch", detail: "Slack", service: "slack", at: 71.0, end: 73.5, input: "#launch", output: "Posted with the branch and preview link" },
  { id: "wrap", parent: "root", kind: "llm", name: "Wrap up", detail: "Opus 5.5", service: "anthropic", at: 74.0, end: 81.5, cost: 0.03, tin: 4100, tout: 600, input: "Results from the three agents", output: "Launch summary for you" },
];

/** The demo trace at `t` ms after its start (t0 is the wall-clock origin). */
export function demoSpans(t: number, t0: number): Span[] {
  const out: Span[] = [];
  for (const s of S) {
    const at = s.at * 1000;
    if (at > t) continue;
    const end = s.end * 1000;
    const done = end <= t;
    // Model calls bill as they stream, so the totals tick while they run.
    const k = done ? 1 : Math.min(1, (t - at) / (end - at));
    out.push({
      id: `demo:${s.id}`,
      runId: "demo",
      parentId: s.parent ? `demo:${s.parent}` : null,
      kind: s.kind,
      name: s.name,
      detail: s.detail,
      service: s.service,
      status: done ? (s.error ? "failed" : "done") : "running",
      startedAt: t0 + at,
      endedAt: done ? t0 + end : null,
      tokensIn: Math.round((s.tin ?? 0) * (s.kind === "llm" ? Math.max(k, 0.6) : 1)),
      tokensOut: Math.round((s.tout ?? 0) * k),
      cost: (s.cost ?? 0) * (s.kind === "llm" ? k : done ? 1 : 0),
      input: s.input,
      output: done ? s.output : undefined,
      error: done ? s.error : undefined,
    });
  }
  return out;
}
