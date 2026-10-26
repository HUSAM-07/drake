// The spec as a shared document: the person edits it directly, and asks the agent for changes
// either to a passage they selected or to the whole spec. The agent's answer is a suggestion the
// person accepts or rejects; nothing it writes lands in the spec on its own.
import type { LLM } from "./llm/openrouter";
import { extractJson } from "./util";

export interface SpecEditRequest {
  spec: string;
  instruction: string;
  /** The passage to change, with a little of what's around it to find it again. */
  selection?: { text: string; before?: string; after?: string } | null;
  /** The task, for context. */
  title: string;
  repo: string;
}

export type SpecEditResult =
  | { mode: "selection"; replacement: string; note: string }
  | { mode: "document"; spec: string; note: string };

const MAX_SPEC = 100_000;

export function specEditMessages(r: SpecEditRequest): { role: "system" | "user"; content: string }[] {
  const system = `You co-edit a technical spec with a software engineer. The spec is Markdown. Change only what the request asks for, keep the author's voice and the document's structure, and never invent facts about the codebase that the spec doesn't already state. Reply with JSON only.`;
  if (r.selection) {
    return [
      { role: "system", content: system },
      {
        role: "user",
        content: `Spec for "${r.title}" (${r.repo}):\n<spec>\n${r.spec.slice(0, MAX_SPEC)}\n</spec>\n\nThe engineer selected this passage:\n<selection>\n${r.selection.text}\n</selection>\n\nRequest: ${r.instruction}\n\nRewrite only the selected passage. Reply as {"replacement": "<the new passage, Markdown, same scope as the selection>", "note": "<one short sentence on what you changed>"}. If the request can't apply to this passage, return it unchanged and say why in the note.`,
      },
    ];
  }
  return [
    { role: "system", content: system },
    {
      role: "user",
      content: `Spec for "${r.title}" (${r.repo}):\n<spec>\n${r.spec.slice(0, MAX_SPEC)}\n</spec>\n\nRequest: ${r.instruction}\n\nReturn the whole revised spec. Reply as {"spec": "<the full revised spec, Markdown>", "note": "<one or two short sentences on what you changed>"}.`,
    },
  ];
}

/** Reads the model's JSON; null if it isn't the expected shape. */
export function parseSpecEdit(text: string, selection: boolean): SpecEditResult | null {
  const j = extractJson<{ replacement?: unknown; spec?: unknown; note?: unknown }>(text);
  if (!j) return null;
  const note = typeof j.note === "string" ? j.note.slice(0, 500) : "";
  if (selection) return typeof j.replacement === "string" ? { mode: "selection", replacement: j.replacement.slice(0, MAX_SPEC), note } : null;
  return typeof j.spec === "string" && j.spec.trim() ? { mode: "document", spec: j.spec.slice(0, MAX_SPEC), note } : null;
}

export async function suggestSpecEdit(llm: LLM, model: string, r: SpecEditRequest): Promise<SpecEditResult & { usage: { costUsd: number | null } }> {
  const res = await llm.chat({ model, messages: specEditMessages(r), responseFormat: "json", maxTokens: r.selection ? 4000 : 16000 });
  const parsed = parseSpecEdit(res.content ?? "", !!r.selection);
  if (!parsed) throw new Error("The agent's answer couldn't be read. Try again.");
  return { ...parsed, usage: { costUsd: res.usage?.cost ?? null } };
}
