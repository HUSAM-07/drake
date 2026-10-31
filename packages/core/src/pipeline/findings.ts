// What reviewers say, made safe to act on: their JSON is validated (a model's reply is data, never
// trusted shape), findings from several reviewers are merged and deduped, disputes carry across
// rounds, and code findings are placed on the diff's lines (an out-of-hunk finding goes to the
// review summary instead of being dropped).
import type { CodeFinding, CodeSeverity, Finding, FindingStatus, Question, SpecFinding, SpecSeverity } from "./types";

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const SPEC_SEV: SpecSeverity[] = ["blocker", "major", "minor"];
const CODE_SEV: CodeSeverity[] = ["blocker", "major", "minor", "nit"];

/** The first JSON object in a model's reply: bare, fenced (```json) or after some prose. */
export function extractReplyJson(text: string): unknown {
  const fenced = /```(?:json)?\s*\n([\s\S]*?)```/.exec(text);
  const candidates = [fenced?.[1], text];
  for (const c of candidates) {
    if (!c) continue;
    const start = c.indexOf("{");
    const end = c.lastIndexOf("}");
    if (start < 0 || end <= start) continue;
    try {
      return JSON.parse(c.slice(start, end + 1));
    } catch {
      // try the next candidate
    }
  }
  return null;
}

export interface SpecReview {
  verdict: "approve" | "revise";
  findings: Omit<SpecFinding, "raisedBy" | "round" | "status">[];
  questions: Omit<Question, "source">[];
  /** Ids of earlier findings this reviewer now considers resolved (re-review rounds). */
  close: string[];
}

/** A council reviewer's reply (02 §3 schema), or null when it isn't one. Bad entries are dropped, not the whole review. */
export function parseSpecReview(text: string): SpecReview | null {
  const j = extractReplyJson(text) as Record<string, any> | null;
  if (!j || typeof j !== "object") return null;
  const verdict = j.verdict === "approve" || j.verdict === "revise" ? j.verdict : null;
  if (!verdict) return null;
  const findings = (Array.isArray(j.findings) ? j.findings : [])
    .slice(0, 30)
    .map((f: any, i: number) => ({
      kind: "spec" as const,
      id: str(f?.id, 40) || `f${i + 1}`,
      severity: SPEC_SEV.includes(f?.severity) ? (f.severity as SpecSeverity) : "minor",
      section: str(f?.section, 120) || "General",
      ...(str(f?.quote, 400) ? { quote: str(f.quote, 400) } : {}),
      problem: str(f?.problem, 2000),
      proposal: str(f?.proposal, 2000),
    }))
    .filter((f: { problem: string }) => f.problem);
  const questions = (Array.isArray(j.questions) ? j.questions : [])
    .slice(0, 10)
    .map((q: any, i: number) => ({
      id: str(q?.id, 40) || `q${i + 1}`,
      question: str(q?.question, 500),
      why: str(q?.why, 1000),
      ...(Array.isArray(q?.options) ? { options: q.options.map((o: unknown) => str(o, 200)).filter(Boolean).slice(0, 6) } : {}),
    }))
    .filter((q: { question: string }) => q.question);
  const close = (Array.isArray(j.close) ? j.close : []).map((x: unknown) => str(x, 40)).filter(Boolean);
  return { verdict, findings, questions, close };
}

export interface CodeReview {
  verdict: "approve" | "revise";
  summary: string;
  findings: Omit<CodeFinding, "raisedBy" | "round" | "status">[];
  close: string[];
}

export function parseCodeReview(text: string): CodeReview | null {
  const j = extractReplyJson(text) as Record<string, any> | null;
  if (!j || typeof j !== "object") return null;
  const verdict = j.verdict === "approve" || j.verdict === "revise" ? j.verdict : Array.isArray(j.findings) ? (j.findings.length ? "revise" : "approve") : null;
  if (!verdict) return null;
  const findings = (Array.isArray(j.findings) ? j.findings : [])
    .slice(0, 50)
    .map((f: any, i: number) => {
      const line = Number(f?.line);
      const endLine = Number(f?.endLine);
      return {
        kind: "code" as const,
        id: str(f?.id, 40) || `c${i + 1}`,
        severity: CODE_SEV.includes(f?.severity) ? (f.severity as CodeSeverity) : "minor",
        file: str(f?.file, 400).replace(/^\.?\//, ""),
        line: Number.isInteger(line) && line > 0 ? line : 0,
        ...(Number.isInteger(endLine) && endLine >= line ? { endLine } : {}),
        title: str(f?.title, 200),
        body: str(f?.body, 4000),
        ...(str(f?.suggestion, 4000) ? { suggestion: str(f.suggestion, 4000) } : {}),
        confidence: f?.confidence === "high" ? ("high" as const) : ("medium" as const),
      };
    })
    .filter((f: { title: string; file: string }) => f.title && f.file);
  const close = (Array.isArray(j.close) ? j.close : []).map((x: unknown) => str(x, 40)).filter(Boolean);
  return { verdict, summary: str(j.summary, 4000), findings, close };
}

/** How a writer or builder answered each finding: in a trailing JSON block `{ "responses": [{ id, status, note }] }`. */
export function parseResponses(text: string): { body: string; responses: { id: string; status: "fixed" | "disputed"; note: string }[] } {
  const m = /<responses>\s*([\s\S]*?)\s*<\/responses>/.exec(text);
  const block = m ? m[1] : null;
  const body = (m ? text.replace(m[0], "") : text).trim();
  if (!block) return { body, responses: [] };
  const j = extractReplyJson(block) as { responses?: unknown } | unknown[] | null;
  const list = Array.isArray(j) ? j : Array.isArray((j as any)?.responses) ? (j as any).responses : [];
  return {
    body,
    responses: list
      .map((r: any) => ({ id: str(r?.id, 40), status: r?.status === "disputed" ? ("disputed" as const) : ("fixed" as const), note: str(r?.note, 1000) }))
      .filter((r: { id: string }) => r.id),
  };
}

// ------------------------------------------------------------------ dedupe

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2));

/** Word overlap (Jaccard) of two texts, 0..1. The cheap stand-in for embedding similarity. */
export function similarity(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both);
}

const quotesOverlap = (a?: string, b?: string) => {
  if (!a || !b) return false;
  const x = a.toLowerCase().trim();
  const y = b.toLowerCase().trim();
  return x.includes(y) || y.includes(x);
};

const rank = { blocker: 0, major: 1, minor: 2, nit: 3 } as const;

/** Same issue: same section and overlapping quote, or very similar wording (spec); same file, nearby lines and a similar title (code). */
export function sameFinding(a: Finding, b: Finding): boolean {
  if (a.kind === "spec" && b.kind === "spec") {
    const sameSection = a.section.toLowerCase() === b.section.toLowerCase();
    return (sameSection && quotesOverlap(a.quote, b.quote)) || similarity(`${a.problem} ${a.proposal}`, `${b.problem} ${b.proposal}`) > 0.6;
  }
  if (a.kind === "code" && b.kind === "code") {
    if (a.file !== b.file) return false;
    const near = Math.abs(a.line - b.line) <= 3;
    return (near && similarity(a.title, b.title) > 0.3) || similarity(`${a.title} ${a.body}`, `${b.title} ${b.body}`) > 0.6;
  }
  return false;
}

/**
 * Adds a round's findings to the ones already known. A duplicate of an open finding joins it (its
 * reviewer is added, the severity takes the higher of the two); a duplicate of a fixed one reopens
 * it; anything else is new. A blocker raised by only one reviewer stays a blocker.
 */
export function mergeFindings<F extends Finding>(known: F[], incoming: { finding: Omit<F, "raisedBy" | "round" | "status">; by: string }[], round: number, idPrefix: string): F[] {
  const out = known.map((f) => ({ ...f, raisedBy: [...f.raisedBy] }));
  let n = out.length;
  for (const { finding, by } of incoming) {
    const candidate = { ...finding, raisedBy: [by], round, status: "open" as FindingStatus } as unknown as F;
    const dup = out.find((f) => f.status !== "wontfix" && sameFinding(f, candidate));
    if (dup) {
      if (!dup.raisedBy.includes(by)) dup.raisedBy.push(by);
      if (rank[candidate.severity] < rank[dup.severity]) (dup as Finding).severity = candidate.severity as never;
      if (dup.status === "fixed") {
        dup.status = "open";
        dup.round = round;
        dup.verified = false;
      }
      continue;
    }
    out.push({ ...candidate, id: `${idPrefix}${++n}` });
  }
  return out;
}

/** Applies the writer's/builder's answers: fixed or disputed, with the note. Unknown ids are ignored. */
export function applyResponses<F extends Finding>(findings: F[], responses: { id: string; status: "fixed" | "disputed"; note: string }[], extra: Partial<F> = {}): F[] {
  const by = new Map(responses.map((r) => [r.id, r]));
  return findings.map((f) => {
    const r = by.get(f.id);
    if (!r || (f.status !== "open" && f.status !== "disputed")) return f;
    return { ...f, status: r.status, response: r.note || (r.status === "fixed" ? "Fixed" : "Disputed"), ...(r.status === "fixed" ? extra : {}) };
  });
}

/** Findings a reviewer closed in a re-review round are fixed; disputed ones it keeps stay open for another round. */
export function closeFindings<F extends Finding>(findings: F[], closed: string[]): F[] {
  const set = new Set(closed);
  return findings.map((f) => (set.has(f.id) && f.status !== "wontfix" ? { ...f, status: "fixed" as FindingStatus, verified: true } : f));
}

/**
 * What the next review round must see: open and disputed findings, and ones the writer or builder
 * says are fixed that no reviewer has closed yet (so a reviewer can close them or keep them).
 */
export const toReReview = <F extends Finding>(fs: F[]) => fs.filter((f) => f.status === "open" || f.status === "disputed" || (f.status === "fixed" && !f.verified && !!f.response));

/** Unresolved blockers: open, or disputed (the writer disagreed, the reviewers haven't agreed yet). */
export const blockers = <F extends Finding>(fs: F[]) => fs.filter((f) => f.severity === "blocker" && (f.status === "open" || f.status === "disputed"));
export const unresolved = <F extends Finding>(fs: F[]) => fs.filter((f) => f.status === "open" || f.status === "disputed");

// ------------------------------------------------------------------ diff placement

export interface Hunk {
  file: string;
  /** New-side line ranges a review comment may sit on (RIGHT side). */
  start: number;
  end: number;
}

/** The new-side line ranges of a unified diff (`git diff`, GitHub's compare in diff format). */
export function parseHunks(diff: string): Hunk[] {
  const hunks: Hunk[] = [];
  let file: string | null = null;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      const p = line.slice(4).trim();
      file = p === "/dev/null" ? null : p.replace(/^b\//, "");
      continue;
    }
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (m && file) {
      const start = Number(m[1]);
      const len = m[2] === undefined ? 1 : Number(m[2]);
      if (len > 0) hunks.push({ file, start, end: start + len - 1 });
    }
  }
  return hunks;
}

/** The changed files of a diff, in order. */
export const diffFiles = (diff: string) => [...new Set(parseHunks(diff).map((h) => h.file))];

/** Marks each code finding inline (its line is in a hunk) or out-of-hunk (it goes to the summary). */
export function placeFindings(findings: CodeFinding[], diff: string): CodeFinding[] {
  const hunks = parseHunks(diff);
  return findings.map((f) => {
    const inHunk = f.line > 0 && hunks.some((h) => h.file === f.file && f.line >= h.start && f.line <= h.end);
    return { ...f, outOfHunk: !inHunk };
  });
}

const SEV_LABEL: Record<CodeSeverity, string> = { blocker: "Blocker", major: "Major", minor: "Minor", nit: "Nit" };

/** A GitHub review from placed findings: inline comments plus a summary that carries the out-of-hunk ones. */
export function reviewBody(round: number, findings: CodeFinding[], marker: string, summary: string): { body: string; comments: { path: string; line: number; side: "RIGHT"; body: string }[] } {
  const comment = (f: CodeFinding) => `**${SEV_LABEL[f.severity]}: ${f.title}**\n\n${f.body}${f.suggestion ? `\n\n\`\`\`suggestion\n${f.suggestion}\n\`\`\`` : ""}\n\n<sub>Raised by ${f.raisedBy.join(", ")}</sub>`;
  const inline = findings.filter((f) => !f.outOfHunk);
  const outside = findings.filter((f) => f.outOfHunk);
  const counts = CODE_SEV.map((s) => [s, findings.filter((f) => f.severity === s).length] as const).filter(([, n]) => n);
  const lines = [
    `### shipwith AI review · round ${round}`,
    summary ? `\n${summary}` : "",
    findings.length ? `\n${counts.map(([s, n]) => `${n} ${SEV_LABEL[s].toLowerCase()}`).join(" · ")}` : "\nNo findings: the reviewers are happy with this change.",
    outside.length ? `\n#### Not on a changed line\n\n${outside.map((f) => `- \`${f.file}${f.line ? `:${f.line}` : ""}\` **${SEV_LABEL[f.severity]}: ${f.title}**: ${f.body}`).join("\n")}` : "",
    `\n${marker}`,
  ];
  return { body: lines.filter(Boolean).join("\n"), comments: inline.map((f) => ({ path: f.file, line: f.endLine ?? f.line, side: "RIGHT" as const, body: comment(f) })) };
}

/** The hidden marker that keys a posted review to (task, round), so it's never posted twice. */
export const reviewMarker = (taskId: string, key: string) => `<!-- shipwith:review ${taskId} ${key} -->`;
