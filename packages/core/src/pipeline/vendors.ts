// Council diversity (02 §3): reviewers come from vendors other than the writer's, so one vendor's
// blind spots don't review themselves. A connection's vendor is read from its driver and flavor,
// and for routers (OpenRouter) from the model id's prefix.

/** The model vendor behind a connection + model ("anthropic", "openai", "google"…). */
export function vendorOf(driver: string, flavor: string | null | undefined, model: string): string {
  if (driver === "claude-code" || driver === "anthropic") return "anthropic";
  if (driver === "codex") return "openai";
  if (driver === "cursor") return "cursor";
  if (driver.startsWith("acp")) return flavor === "gemini" ? "google" : (flavor ?? "acp");
  if (driver === "openai-compatible") {
    if (flavor === "google") return "google";
    if (flavor && flavor !== "custom" && flavor !== "litellm" && flavor !== "ollama" && flavor !== "lmstudio") return flavor;
  }
  // Routers and proxies: the model id says who made it ("anthropic/claude-…", "google/gemini-…").
  const prefix = /^([a-z0-9-]+)\//i.exec(model)?.[1]?.toLowerCase();
  if (prefix) return prefix === "x-ai" ? "xai" : prefix;
  if (/^claude/i.test(model)) return "anthropic";
  if (/^(gpt|o\d)/i.test(model)) return "openai";
  if (/^gemini/i.test(model)) return "google";
  if (/^grok/i.test(model)) return "xai";
  return driver;
}

export interface ReviewerCandidate {
  connectionId: string;
  model: string;
  label: string;
  vendor: string;
  family: "api" | "agent";
}

/**
 * Up to `max` reviewers, one per vendor, never the writer's vendor while another is connected.
 * With only the writer's vendor connected: one reviewer on a different model, and a note saying the
 * council isn't cross-vendor.
 */
export function pickReviewers(candidates: ReviewerCandidate[], writer: { vendor: string; model: string } | null, max = 2): { reviewers: ReviewerCandidate[]; note: string | null } {
  const others = candidates.filter((c) => !writer || c.vendor !== writer.vendor);
  const out: ReviewerCandidate[] = [];
  for (const c of others) {
    if (out.length >= max) break;
    if (!out.some((r) => r.vendor === c.vendor)) out.push(c);
  }
  if (out.length) return { reviewers: out, note: null };
  const same = candidates.find((c) => !writer || c.model !== writer.model) ?? candidates[0];
  if (!same) return { reviewers: [], note: "No reviewer is connected, so the council was skipped. Connect a second model provider under Settings → Models." };
  return { reviewers: [same], note: `Only ${same.vendor} is connected, so the council isn't cross-vendor: one reviewer on a different model.` };
}
