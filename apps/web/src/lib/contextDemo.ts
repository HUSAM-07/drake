// Scripted context windows for the Context Map demo (/context-demo): three agents whose contexts
// fill up over ~30s. demoContext(agent, t) is that agent's map t seconds in.
import type { ContextItem, ContextMapData } from "@shipwith/core";
import type { ContextAgent } from "../components/ContextMap";

const TOOLS = ["github", "shell", "web_search", "read_file", "edit_file", "browser", "vercel", "sentry", "stripe", "slack", "datadog", "posthog"].map((name) => ({
  name: name === "shell" ? "terminal" : name === "web_search" ? "search" : name,
  service: ({ shell: "terminal", web_search: "search", read_file: "files", edit_file: "files", browser: "globe" } as Record<string, string>)[name] ?? name,
}));

type Spec = Omit<ContextItem, "tokens"> & { at: number; grow: [number, number][] };
const item = (id: string, kind: ContextItem["kind"], name: string, label: string, at: number, grow: [number, number][], rest: Partial<ContextItem> = {}): Spec => ({ id, kind, name, label, at, grow, ...rest });

export const DEMO_AGENTS: (ContextAgent & { model: string; items: Spec[] })[] = [
  {
    id: "checkout",
    name: "Checkout fixer",
    modelLabel: "Opus 5.5",
    vendor: "anthropic",
    model: "anthropic/claude-opus-5.5",
    window: 200_000,
    items: [
      item("system", "system", "System prompt", "System prompt", 0, [[0, 6200]], { detail: "Who it is, its role and how it operates" }),
      item("tools", "tools", "Tool definitions", "Tools", 0, [[0, 14_800]], { detail: "12 tools", tools: TOOLS }),
      item("project", "memory", "Project memory", "Memory", 1.5, [[1.5, 9400]], { detail: "Notes on the checkout service and its tests" }),
      item("spec", "file", "checkout.spec.ts", "File", 4, [[4, 8200]], { detail: "Read at 0:12" }),
      item("payment", "file", "payment.ts", "File", 7, [[7, 17_600]], { detail: "Read at 0:24" }),
      item("chat", "chat", "Chat", "Chat", 2.5, [[2.5, 3900], [8, 8200], [11, 11_300], [15, 14_400], [19, 17_500], [24, 20_900]], { detail: "41 turns with you and the agent" }),
      item("tests", "result", "Test run · 20×", "Tool result", 13, [[13, 4400], [16, 11_800], [19, 18_600], [22, 22_400]], { detail: "20 runs of pnpm test checkout, last at 1:51" }),
      item("stripe", "file", "stripe.ts (mock)", "File", 21, [[21, 11_800]], { service: "stripe", detail: "Read at 1:47" }),
    ],
  },
  {
    id: "scout",
    name: "Codebase scout",
    modelLabel: "Gemini Pro",
    vendor: "google",
    model: "google/gemini-3-pro",
    window: 500_000,
    items: [
      item("system", "system", "System prompt", "System prompt", 0, [[0, 4800]], { detail: "Who it is, its role and how it operates" }),
      item("tools", "tools", "Tool definitions", "Tools", 0, [[0, 9800]], { detail: "8 tools", tools: TOOLS.slice(0, 8) }),
      item("project", "memory", "Project memory", "Memory", 1, [[1, 7400]], { detail: "Architecture notes" }),
      item("api", "file", "src/api/", "Folder", 3, [[3, 12_000], [8, 32_900], [12, 50_700], [16, 62_000]], { detail: "38 files read at 0:31" }),
      item("billing", "file", "src/billing/", "Folder", 10, [[10, 14_000], [15, 46_600], [20, 86_900]], { detail: "51 files read at 0:40" }),
      item("search", "web", "Search results", "Web page", 18, [[18, 6800], [24, 14_200]], { detail: "7 searches, last at 1:02" }),
      item("chat", "chat", "Chat", "Chat", 2, [[2, 1200], [20, 3800]], { detail: "6 turns with you and the agent" }),
    ],
  },
  {
    id: "support",
    name: "Support triage",
    modelLabel: "GPT-5",
    vendor: "openai",
    model: "openai/gpt-5",
    window: 128_000,
    items: [
      item("system", "system", "System prompt", "System prompt", 0, [[0, 4800]], { detail: "Who it is, its role and how it operates" }),
      item("tools", "tools", "Tool definitions", "Tools", 0, [[0, 11_200]], { detail: "10 tools", tools: TOOLS.slice(0, 10) }),
      item("playbook", "memory", "Support playbook", "Memory", 1, [[1, 6400]], { detail: "Tone, escalation and refund rules" }),
      item("refund", "file", "Refund policy", "Doc", 3, [[3, 9100], [6, 12_400]], { service: "notion", detail: "Opened at 0:09" }),
      item("chat", "chat", "Chat", "Chat", 5, [[5, 2100], [14, 5400]], { detail: "9 turns with you and the agent" }),
      item("ticket", "result", "Ticket #4821", "Tool result", 9, [[9, 9200]], { detail: "Customer thread, 14 messages" }),
      item("charges", "result", "Stripe charges", "Tool result", 16, [[16, 10_900]], { service: "stripe", detail: "3 calls, last at 0:52" }),
    ],
  },
];

export function demoContext(agentId: string, t: number): ContextMapData {
  const a = DEMO_AGENTS.find((x) => x.id === agentId) ?? DEMO_AGENTS[0];
  const items: ContextItem[] = [];
  for (const s of a.items) {
    if (s.at > t) continue;
    // Linear growth between the scripted points.
    let tokens = s.grow[0][1];
    for (let i = 1; i < s.grow.length; i++) {
      const [t0, v0] = s.grow[i - 1];
      const [t1, v1] = s.grow[i];
      if (t >= t1) tokens = v1;
      else if (t > t0) tokens = Math.round(v0 + ((v1 - v0) * (t - t0)) / (t1 - t0));
    }
    const { at: _at, grow: _grow, ...rest } = s;
    items.push({ ...rest, tokens });
  }
  return { model: a.model, modelLabel: a.modelLabel, vendor: a.vendor, window: a.window, used: items.reduce((n, i) => n + i.tokens, 0), compactAt: 60_000, items };
}
