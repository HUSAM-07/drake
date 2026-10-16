// Layered memory helpers.
//   1. working context  — the run's transcript (context.ts)
//   2. core memory      — small, always in the system prompt
//   3. long-term memory — searched on demand (memory_search)
//   4. shared memory    — account-wide, visible to every bot
import type { MemoryItem } from "./types";

const STOP = new Set(["the", "and", "for", "with", "that", "this", "from", "have", "what", "about", "into", "your", "you", "are", "was", "but"]);

export function terms(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

/** Lexical relevance with recency tie-break. Small, dependency-free, good for thousands of items. */
export function rankMemories(items: MemoryItem[], query: string, limit = 8, now = Date.now()): MemoryItem[] {
  const q = terms(query);
  if (q.length === 0) return [...items].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  const scored = items.map((m) => {
    const hay = `${m.content} ${m.tags.join(" ")}`.toLowerCase();
    let score = 0;
    for (const t of q) {
      if (m.tags.some((tag) => tag.toLowerCase() === t)) score += 3;
      if (hay.includes(t)) score += 1;
    }
    const ageDays = (now - m.createdAt) / 86_400_000;
    score += Math.max(0, 0.5 - ageDays / 365);
    return { m, score };
  });
  return scored
    .filter((s) => s.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.m);
}
