// The thick-server harness: executes one durable step of a run against a host store.
// The host (BotAgent Durable Object, or an in-memory store in tests) persists everything;
// the harness holds no state between steps, so any step can be retried or replayed.
import { buildContext, buildSystemPrompt, entryTokens, planCompaction, summarise } from "../context";
import type { LLM } from "../llm/openrouter";
import type { ServerEvent } from "../protocol";
import { approvalTtlMs, autoReview } from "../review";
import { gateWake, isHumanInitiated, isUnattended, needsGate } from "../router";
import type {
  Approval,
  BotConfig,
  ChatMessage,
  MemoryItem,
  ReplyTarget,
  RunRecord,
  Span,
  ToolCall,
  TranscriptEntry,
  Usage,
  WakeEvent,
} from "../types";
import { addUsage } from "../types";
import { estimateTokens, id, safeJsonParse } from "../util";
import type { WidgetData } from "../widgets";
import { executeTool } from "./execute";
import { argSummary, clip, llmName, modelFamily, modelLabel, toolService, usageFields } from "./spans";
import type {
  ApprovalOutput,
  ContextOutput,
  FinishOutput,
  GateOutput,
  ModelOutput,
  ReviewOutput,
  StepInput,
  StepOutput,
  ToolOutput,
} from "./plan";
import { CORE_TOOL_NAMES, isSensitive, NO_SIDE_EFFECTS, TOOL_MAP, toSchemas, type ToolRuntime } from "./tools";

export type NewEntry = Omit<TranscriptEntry, "id" | "botId" | "createdAt"> & { createdAt?: number };

export interface HarnessStore {
  bot(): BotConfig;
  getRun(runId: string): RunRecord;
  saveRun(run: RunRecord): void;
  /** Entries for a thread after the latest compaction cutoff, chronological. */
  history(thread: string): TranscriptEntry[];
  compaction(thread: string): { summary: string; cutoffId: string } | null;
  setCompaction(thread: string, summary: string, cutoffId: string): void;
  append(entry: NewEntry): TranscriptEntry;
  findToolCall(runId: string, callId: string): { call: ToolCall; entry: TranscriptEntry } | null;
  coreMemory(): MemoryItem[];
  skillsIndex(): { name: string; description: string }[];
  team(): { handle: string; name: string; role: string }[];
  /** Lines describing the account's connected services (optional). */
  connections?(): string[];
  /** The project the bot works in (optional). */
  project?(): { name: string; description: string } | null;
  /** Events attached to the run when it started. */
  runEvents(runId: string): WakeEvent[];
  /** Pending events on the thread that arrived mid-run; attaches them to the run. */
  takeNewEvents(runId: string, thread: string): WakeEvent[];
  markEvents(runId: string, status: "consumed" | "skipped"): void;
  createApproval(approval: Approval): void;
  getApproval(approvalId: string): Approval | null;
  updateApproval(approval: Approval): void;
  emit(event: ServerEvent): void;
  /** Deliver the final reply of a human-initiated run back to the surface it came from. */
  deliverReply(run: RunRecord, text: string, target: ReplyTarget | null | undefined): Promise<void>;
  /** Trace spans (optional): upsert by id. */
  putSpan?(span: Span): void;
  /** Drops the spans under a step (ids starting with the prefix) before that step re-runs. */
  clearSpans?(runId: string, idPrefix: string): void;
}

export interface HarnessModels {
  main: string;
  fast: string;
  review: string;
}

export interface HarnessLimits {
  maxIterations: number;
  compactAtTokens: number;
  keepRecentTokens: number;
  subagentMaxIterations: number;
}

export const DEFAULT_LIMITS: HarnessLimits = {
  maxIterations: 24,
  compactAtTokens: 60_000,
  keepRecentTokens: 16_000,
  subagentMaxIterations: 12,
};

export interface HarnessDeps {
  llm: LLM;
  models: HarnessModels;
  store: HarnessStore;
  runtime: ToolRuntime;
  limits?: Partial<HarnessLimits>;
  now?: () => number;
}

export class Harness {
  private limits: HarnessLimits;
  private now: () => number;

  constructor(private deps: HarnessDeps) {
    this.limits = { ...DEFAULT_LIMITS, ...(deps.limits ?? {}) };
    this.now = deps.now ?? (() => Date.now());
  }

  get maxIterations(): number {
    return this.limits.maxIterations;
  }

  async step(runId: string, input: StepInput): Promise<StepOutput> {
    switch (input.kind) {
      case "gate":
        return this.gate(runId);
      case "context":
        return this.context(runId);
      case "model":
        return this.model(runId, input.iteration, input.last);
      case "review":
        return this.review(runId, input.callId);
      case "approval":
        return this.approval(input.approvalId, input.mode);
      case "tool":
        return this.tool(runId, input.callId, input.decision, input.reason);
      case "finish":
        return this.finish(runId, input.status, input.error, input.limitHit);
    }
  }

  // ---------------------------------------------------------------- steps

  private async gate(runId: string): Promise<GateOutput> {
    const { store } = this.deps;
    const run = store.getRun(runId);
    const events = store.runEvents(runId);
    if (events.length === 0) return { proceed: false, reason: "no events" };
    const root = this.span(run, this.rootSpan(run));
    let decision: GateOutput = { proceed: true, reason: "human-initiated or explicit work" };
    if (needsGate(events)) {
      const fast = this.deps.models.fast;
      const gs = this.span(run, { id: `${runId}:gate`, parentId: root?.id ?? null, kind: "llm", name: "Wake gate", detail: modelLabel(fast), service: modelFamily(fast), startedAt: this.now() });
      const d = await gateWake(this.deps.llm, fast, store.bot().role, events);
      if (d.usage) this.addUsage(run, d.usage);
      this.endSpan(run, gs, { ...usageFields(d.usage), output: clip(`${d.proceed ? "Proceed" : "Skip"}: ${d.reason}`) });
      decision = { proceed: d.proceed, reason: d.reason };
    }
    if (decision.proceed) {
      for (const e of events) this.appendWake(e);
      run.status = "running";
      store.saveRun(run);
      store.emit({ type: "run.status", botId: run.botId, run });
    }
    return decision;
  }

  private async context(runId: string): Promise<ContextOutput> {
    const { store } = this.deps;
    const run = store.getRun(runId);
    const bot = store.bot();
    const entries = store.history(run.thread);
    const cut = planCompaction(entries, this.limits.compactAtTokens, this.limits.keepRecentTokens);
    if (cut <= 0) return { compacted: false };
    const prev = store.compaction(run.thread)?.summary ?? null;
    const fast = this.deps.models.fast;
    const cs = this.span(run, { id: `${runId}:context`, parentId: `${runId}:root`, kind: "llm", name: "Compact context", detail: modelLabel(fast), service: modelFamily(fast), startedAt: this.now(), input: `${cut} earlier messages` });
    const { summary, usage } = await summarise(this.deps.llm, fast, entries.slice(0, cut), prev, bot.timezone);
    this.endSpan(run, cs, { ...usageFields(usage), output: clip(summary) });
    store.setCompaction(run.thread, summary, entries[cut - 1].id);
    this.addUsage(run, usage);
    store.emit({ type: "run.step", botId: run.botId, runId, step: "compacted", detail: `${cut} entries summarised` });
    await this.compactionNote(run, entries, cut, prev, summary);
    return { compacted: true };
  }

  /**
   * Compaction is the moment to show the person their context: a UI-only note (never sent to the
   * model) with a Context Map of what's in memory now and the history tokens before and after.
   */
  private async compactionNote(run: RunRecord, entries: TranscriptEntry[], cut: number, prev: string | null, summary: string): Promise<void> {
    const { store, runtime } = this.deps;
    const before = entries.reduce((n, e) => n + entryTokens(e), estimateTokens(prev ?? ""));
    const after = entries.slice(cut).reduce((n, e) => n + entryTokens(e), estimateTokens(summary));
    let data: WidgetData = { kind: "widget", widget: "context", props: {} };
    try {
      if (runtime.showWidget) data = (await runtime.showWidget("context", {})).data;
    } catch {
      // The note still says what happened; the map can be opened from there.
    }
    const entry = store.append({
      runId: run.id,
      thread: run.thread,
      kind: "system_note",
      role: "user",
      text: `Earlier messages were summarised to keep the conversation within the context window (${cut} messages, ~${Math.round(before / 1000)}k → ~${Math.round(after / 1000)}k tokens).`,
      visible: true,
      surface: "system",
      data: { ...data, reason: "compaction", tokens: { before, after } } satisfies WidgetData,
    });
    store.emit({ type: "message", botId: run.botId, entry });
  }

  private async model(runId: string, iteration: number, last: boolean): Promise<ModelOutput> {
    const { store, llm } = this.deps;
    const run = store.getRun(runId);
    if (run.status === "cancelled") return { toolCalls: [], cancelled: true };
    const bot = store.bot();

    if (iteration > 0) {
      for (const e of store.takeNewEvents(runId, run.thread)) this.appendWake(e);
    }

    const messages = this.buildMessages(run, bot);
    const tools = toSchemas([...CORE_TOOL_NAMES, ...run.loadedTools]);
    store.emit({ type: "run.step", botId: run.botId, runId, step: "thinking" });
    const model = bot.model || this.deps.models.main;
    const ms = this.span(run, {
      id: `${runId}:model:${iteration}`,
      parentId: `${runId}:root`,
      kind: "llm",
      name: "Model call",
      detail: modelLabel(model),
      service: modelFamily(model),
      startedAt: this.now(),
      input: iteration === 0 ? clip(this.latestRequest(run.thread)) : undefined,
    });
    let res: Awaited<ReturnType<LLM["chat"]>>;
    try {
      res = await llm.chat({
        model,
        messages: messages.messages,
        cacheBreakpoints: messages.cacheBreakpoints,
        tools,
        toolChoice: last ? "none" : "auto",
        maxTokens: 4096,
      });
    } catch (err) {
      this.endSpan(run, ms, { status: "failed", error: clip((err as Error).message, 300) });
      throw err;
    }

    const calls = last ? [] : res.toolCalls.filter((c) => c.function.name);
    this.endSpan(run, ms, {
      name: llmName(res.content, calls),
      ...usageFields(res.usage),
      output: clip(res.content || calls.map((c) => `${c.function.name}(${argSummary(safeJsonParse(c.function.arguments, null))})`).join(", ")),
    });
    const human = isHumanInitiated(run.primaryKind);
    const hasSend = calls.some((c) => c.function.name === "send_to_user");
    const entry = store.append({
      runId,
      thread: run.thread,
      kind: calls.length ? "tool_call" : "assistant",
      role: "assistant",
      text: res.content ?? "",
      toolCalls: calls.length ? calls : null,
      visible: (human && !!res.content?.trim()) || hasSend,
      author: bot.handle,
      surface: "system",
    });
    store.emit({ type: "message", botId: run.botId, entry });

    run.steps += 1;
    this.addUsage(run, res.usage);
    return { toolCalls: calls.map((c) => ({ id: c.id, name: c.function.name })) };
  }

  private async review(runId: string, callId: string): Promise<ReviewOutput> {
    const { store } = this.deps;
    const run = store.getRun(runId);
    const found = store.findToolCall(runId, callId);
    if (!found) return { verdict: "deny", reason: "tool call not found" };
    const name = found.call.function.name;
    const args = safeJsonParse<Record<string, unknown> | null>(found.call.function.arguments, null);
    if (!args || !TOOL_MAP.has(name)) return { verdict: "allow", reason: "invalid call; tool step will report the error" };
    const mode = store.bot().permission ?? "auto";
    // Manual: every action with side effects waits for the human, whatever Auto Review thinks.
    const manual = mode === "manual" && !NO_SIDE_EFFECTS.has(name);
    const unattended = isUnattended(run.primaryKind);
    if (!isSensitive(name, args)) {
      if (!manual) return { verdict: "allow", reason: "not sensitive" };
      return this.ask(run, callId, name, args, "Manual mode: asks before every change.", unattended);
    }

    store.emit({ type: "run.step", botId: run.botId, runId, step: "reviewing", detail: name });
    const reviewStarted = this.now();
    const result = await autoReview(this.deps.llm, this.deps.models.review, {
      tool: name,
      args,
      sensitive: true,
      botRole: store.bot().role,
      request: this.latestRequest(run.thread),
      unattended,
    });
    if (result.usage) {
      // Only when the review model was actually consulted (rules decide for free).
      this.addUsage(run, result.usage);
      const m = this.deps.models.review;
      this.span(run, { id: `${runId}:review:${callId}`, parentId: `${runId}:root`, kind: "llm", name: "Auto review", detail: modelLabel(m), service: modelFamily(m), startedAt: reviewStarted, endedAt: this.now(), status: "done", ...usageFields(result.usage), input: clip(`${name} ${found.call.function.arguments}`, 300), output: clip(`${result.verdict}: ${result.reason}`) });
    }
    // Bypass turns "ask" into "allow"; a deny (e.g. exfiltration) still stands.
    if (result.verdict === "ask" && mode === "bypass") return { verdict: "allow", reason: `bypass: ${result.reason}` };
    if (result.verdict === "allow" && manual) return this.ask(run, callId, name, args, `Manual mode: ${result.reason}`, unattended);
    if (result.verdict !== "ask") return { verdict: result.verdict, reason: `${result.by}: ${result.reason}` };
    return this.ask(run, callId, name, args, result.reason, unattended);
  }

  /** Park the run on a human decision. */
  private ask(run: RunRecord, callId: string, name: string, args: Record<string, unknown>, reason: string, unattended: boolean): ReviewOutput {
    const { store } = this.deps;
    const runId = run.id;
    const ttl = approvalTtlMs(unattended);
    const approval: Approval = {
      id: id("apr"),
      botId: run.botId,
      runId,
      toolCallId: callId,
      tool: name,
      args: args as Approval["args"],
      reason,
      unattended,
      status: "pending",
      createdAt: this.now(),
      expiresAt: this.now() + ttl,
    };
    store.createApproval(approval);
    run.status = "waiting_approval";
    store.saveRun(run);
    store.emit({ type: "approval.requested", botId: run.botId, approval });
    store.emit({ type: "run.status", botId: run.botId, run });
    return { verdict: "ask", reason, approvalId: approval.id, timeoutMs: ttl };
  }

  private async approval(approvalId: string, mode: "check" | "expire"): Promise<ApprovalOutput> {
    const { store } = this.deps;
    const a = store.getApproval(approvalId);
    if (!a) return { status: "expired" };
    if (mode === "expire" && a.status === "pending") {
      a.status = "expired";
      a.resolvedAt = this.now();
      store.updateApproval(a);
      store.emit({ type: "approval.resolved", botId: a.botId, approval: a });
    }
    if (a.status !== "pending") {
      const run = store.getRun(a.runId);
      if (run.status === "waiting_approval") {
        run.status = "running";
        store.saveRun(run);
        store.emit({ type: "run.status", botId: run.botId, run });
      }
    }
    return { status: a.status };
  }

  private async tool(runId: string, callId: string, decision: string, reason?: string): Promise<ToolOutput> {
    const { store, runtime } = this.deps;
    const run = store.getRun(runId);
    const found = store.findToolCall(runId, callId);
    if (!found) return { ok: false };
    const name = found.call.function.name;
    let output: string;
    let ok = false;
    let data: unknown;
    let ran = false;

    const args = safeJsonParse<Record<string, unknown> | null>(found.call.function.arguments, null);
    if (decision === "deny") output = `Not executed — Auto Review denied this action (${reason ?? "policy"}).`;
    else if (decision === "rejected") output = "Not executed — your human rejected this action. Do not retry it; adapt or ask them what they want instead.";
    else if (decision === "expired") output = "Not executed — the approval request expired without an answer. Continue without it, and mention it to the human if it matters.";
    else if (!args) output = `Invalid JSON arguments for ${name}.`;
    else if (!TOOL_MAP.has(name)) output = `Unknown tool "${name}".`;
    else if (!CORE_TOOL_NAMES.includes(name) && !run.loadedTools.includes(name))
      output = `Tool "${name}" is not loaded. Call tool_search first.`;
    else {
      store.emit({ type: "run.step", botId: run.botId, runId, step: "tool", detail: name });
      ran = true;
      const spanId = `${runId}:tool:${callId}`;
      store.clearSpans?.(runId, `${spanId}:`); // a retried step re-runs its sub-agent from scratch
      const model = store.bot().model || this.deps.models.main;
      const ts =
        name === "spawn_subagent"
          ? this.span(run, { id: spanId, parentId: `${runId}:root`, kind: "agent", name: "Sub-agent", detail: modelLabel(model), service: modelFamily(model), startedAt: this.now(), input: clip(args.task) })
          : this.span(run, { id: spanId, parentId: `${runId}:root`, kind: "tool", name, detail: argSummary(args), service: toolService(name), startedAt: this.now(), input: clip(args) });
      if (name === "spawn_subagent") {
        const r = await this.runSubagent(run, String(args.task ?? ""), spanId);
        output = r;
        ok = true;
      } else {
        const res = await executeTool(name, args, runtime, run.loadedTools, {
          callId,
          progress: (d) => store.emit({ type: "tool.progress", botId: run.botId, runId, toolCallId: callId, data: d }),
        });
        output = res.output;
        ok = res.ok;
        data = res.data;
        if (res.loadTools?.length) {
          for (const t of res.loadTools) if (!run.loadedTools.includes(t)) run.loadedTools.push(t);
        }
      }
      this.endSpan(run, ts, { status: ok ? "done" : "failed", output: clip(output), ...(ok ? {} : { error: clip(output.split("\n")[0], 240) }) });
    }
    if (!ran) {
      // Not executed (denied, rejected, expired, invalid): still a point on the trace.
      const at = this.now();
      this.span(run, { id: `${runId}:tool:${callId}`, parentId: `${runId}:root`, kind: "tool", name, detail: argSummary(args), service: toolService(name), startedAt: at, endedAt: at, status: "cancelled", output: clip(output) });
    }

    const entry = store.append({
      runId,
      thread: run.thread,
      kind: "tool_result",
      role: "tool",
      text: output,
      toolCallId: callId,
      toolName: name,
      visible: false,
      surface: "system",
      ...(data === undefined ? {} : { data }),
    });
    store.emit({ type: "message", botId: run.botId, entry });
    if (run.status === "waiting_approval") run.status = "running";
    store.saveRun(run);
    return { ok };
  }

  private async finish(runId: string, status: "completed" | "skipped" | "failed" | "cancelled", error?: string, limitHit?: boolean): Promise<FinishOutput> {
    const { store } = this.deps;
    const run = store.getRun(runId);
    if (run.endedAt) return { status: run.status }; // already finished (idempotent)

    const human = isHumanInitiated(run.primaryKind);

    if (status === "completed" && human) {
      const history = store.history(run.thread).filter((e) => e.runId === runId);
      const lastText = [...history].reverse().find((e) => e.kind === "assistant" && e.text.trim());
      const sentToUser = history.some((e) => e.toolCalls?.some((c) => c.function.name === "send_to_user"));
      if (lastText) await store.deliverReply(run, lastText.text, run.replyTo);
      else if (!sentToUser && limitHit) {
        const note = "I ran out of steps before finishing. Tell me to continue and I'll pick up where I left off.";
        const entry = store.append({ runId, thread: run.thread, kind: "assistant", role: "assistant", text: note, visible: true, author: store.bot().handle, surface: "system" });
        store.emit({ type: "message", botId: run.botId, entry });
        await store.deliverReply(run, note, run.replyTo);
      }
    }
    if (status === "failed" && human) {
      const note = `Something went wrong while working on that: ${error ?? "unknown error"}`;
      const entry = store.append({ runId, thread: run.thread, kind: "system_note", role: "user", text: note, visible: true, surface: "system" });
      store.emit({ type: "message", botId: run.botId, entry });
      await store.deliverReply(run, note, run.replyTo).catch(() => {});
    }

    run.status = status;
    run.error = error ?? null;
    run.endedAt = this.now();
    store.saveRun(run);
    this.span(run, { ...this.rootSpan(run), endedAt: run.endedAt, status: status === "failed" ? "failed" : status === "cancelled" ? "cancelled" : "done", ...(error ? { error: clip(error, 300) } : {}) });
    store.markEvents(runId, status === "skipped" ? "skipped" : "consumed");
    store.emit({ type: "run.status", botId: run.botId, run });
    return { status };
  }

  // ---------------------------------------------------------------- helpers

  private appendWake(e: WakeEvent): void {
    const { store } = this.deps;
    // Human messages are written to the transcript the moment they arrive (so every
    // surface shows them immediately); only background wakes are materialised here.
    if (e.meta && typeof e.meta.entryId === "string") return;
    const entry = store.append({
      runId: e.runId ?? null,
      thread: e.thread,
      kind: "user",
      role: "user",
      text: e.text,
      author: e.author ?? null,
      surface: e.surface,
      visible: e.kind === "user_message",
      wake: { kind: e.kind, surface: e.surface, at: e.receivedAt, author: e.author },
      createdAt: e.receivedAt,
    });
    store.emit({ type: "message", botId: e.botId, entry });
  }

  private buildMessages(run: RunRecord, bot: BotConfig) {
    const { store } = this.deps;
    const system = buildSystemPrompt({
      bot,
      coreMemory: store.coreMemory(),
      skills: store.skillsIndex(),
      team: store.team(),
      connections: store.connections?.() ?? [],
      project: store.project?.() ?? null,
    });
    const comp = store.compaction(run.thread);
    let history = store.history(run.thread);
    if (comp) {
      history = [
        {
          id: "summary",
          botId: bot.id,
          thread: run.thread,
          kind: "summary",
          role: "user",
          text: comp.summary,
          visible: false,
          createdAt: 0,
        },
        ...history,
      ];
    }
    return buildContext(system, history, bot.timezone);
  }

  private latestRequest(thread: string): string {
    const h = this.deps.store.history(thread);
    for (let i = h.length - 1; i >= 0; i--) if (h[i].kind === "user") return h[i].text;
    return "";
  }

  /** The run itself: the top of its trace. Agent spans add up their children's cost. */
  private rootSpan(run: RunRecord): Omit<Span, "runId" | "tokensIn" | "tokensOut" | "cost" | "endedAt" | "status"> {
    const bot = this.deps.store.bot();
    const model = bot.model || this.deps.models.main;
    const input = clip(this.deps.store.runEvents(run.id).map((e) => e.text).join("\n"));
    return { id: `${run.id}:root`, parentId: null, kind: "agent", name: bot.name, detail: modelLabel(model), service: modelFamily(model), startedAt: run.startedAt, ...(input ? { input } : {}) };
  }

  /** Records or updates a span and pushes it live. A no-op for hosts that don't store spans. */
  private span(run: RunRecord, s: Omit<Span, "runId" | "tokensIn" | "tokensOut" | "cost" | "endedAt" | "status"> & Partial<Span>): Span | null {
    const { store } = this.deps;
    if (!store.putSpan) return null;
    const span: Span = { runId: run.id, tokensIn: 0, tokensOut: 0, cost: 0, endedAt: null, status: "running", ...s };
    store.putSpan(span);
    store.emit({ type: "span", botId: run.botId, runId: run.id, span });
    return span;
  }

  private endSpan(run: RunRecord, span: Span | null, patch: Partial<Span>): void {
    if (span) this.span(run, { ...span, endedAt: this.now(), status: "done", ...patch });
  }

  private addUsage(run: RunRecord, usage: Partial<Usage>): void {
    run.usage = addUsage(run.usage, usage);
    this.deps.store.saveRun(run);
  }

  /** Sub-agent: fresh context, same tools minus parent-only ones, non-durable inner loop. */
  private async runSubagent(run: RunRecord, task: string, spanId: string): Promise<string> {
    const { store, llm, runtime } = this.deps;
    const bot = store.bot();
    if (!task.trim()) return "spawn_subagent needs a task.";
    const loaded: string[] = run.loadedTools.filter((t) => !TOOL_MAP.get(t)?.parentOnly);
    const messages: ChatMessage[] = [
      { role: "system", content: buildSystemPrompt({ bot, coreMemory: store.coreMemory(), skills: store.skillsIndex(), team: [], subagent: true }) },
      { role: "user", content: task },
    ];
    const model = bot.model || this.deps.models.main;
    for (let i = 0; i < this.limits.subagentMaxIterations; i++) {
      const last = i === this.limits.subagentMaxIterations - 1;
      const ms = this.span(run, { id: `${spanId}:sub:${i}`, parentId: spanId, kind: "llm", name: "Model call", detail: modelLabel(model), service: modelFamily(model), startedAt: this.now(), input: i === 0 ? clip(task) : undefined });
      let res: Awaited<ReturnType<LLM["chat"]>>;
      try {
        res = await llm.chat({
          model,
          messages,
          tools: toSchemas([...CORE_TOOL_NAMES, ...loaded], { subagent: true }),
          toolChoice: last ? "none" : "auto",
          maxTokens: 4096,
          cacheBreakpoints: [0],
        });
      } catch (err) {
        this.endSpan(run, ms, { status: "failed", error: clip((err as Error).message, 300) });
        throw err;
      }
      this.addUsage(run, res.usage);
      const calls = last ? [] : res.toolCalls;
      this.endSpan(run, ms, { name: llmName(res.content, calls), ...usageFields(res.usage), output: clip(res.content || calls.map((c) => c.function.name).join(", ")) });
      messages.push({ role: "assistant", content: res.content || (calls.length ? null : ""), ...(calls.length ? { tool_calls: calls } : {}) });
      if (calls.length === 0) return `Sub-agent report:\n${res.content || "(no report)"}`;
      for (const c of calls) {
        const name = c.function.name;
        const args = safeJsonParse<Record<string, unknown> | null>(c.function.arguments, null);
        const ts = this.span(run, { id: `${spanId}:sub:${i}:${c.id}`, parentId: spanId, kind: "tool", name, detail: argSummary(args), service: toolService(name), startedAt: this.now(), input: clip(args) });
        let toolOk = true;
        let out: string;
        if (!args) [out, toolOk] = ["Invalid JSON arguments.", false];
        else if (TOOL_MAP.get(name)?.parentOnly) [out, toolOk] = [`${name} is not available to sub-agents.`, false];
        else {
          let allowed = true;
          if (isSensitive(name, args)) {
            const r = await autoReview(llm, this.deps.models.review, {
              tool: name,
              args,
              sensitive: true,
              botRole: bot.role,
              request: task,
              unattended: true,
            });
            if (r.usage) {
              this.addUsage(run, r.usage);
              const rm = this.deps.models.review;
              const at = this.now();
              this.span(run, { id: `${spanId}:sub:${i}:${c.id}:review`, parentId: spanId, kind: "llm", name: "Auto review", detail: modelLabel(rm), service: modelFamily(rm), startedAt: at, endedAt: at, status: "done", ...usageFields(r.usage), output: clip(`${r.verdict}: ${r.reason}`) });
            }
            if (r.verdict !== "allow") {
              allowed = false;
              toolOk = false;
              out = `Not executed (${r.verdict}: ${r.reason}). Sub-agents cannot request approval; report this to the parent.`;
            }
          }
          if (allowed) {
            const res2 = await executeTool(name, args, runtime, loaded);
            out = res2.output;
            toolOk = res2.ok;
            for (const t of res2.loadTools ?? []) if (!loaded.includes(t) && !TOOL_MAP.get(t)?.parentOnly) loaded.push(t);
          }
        }
        this.endSpan(run, ts, { status: toolOk ? "done" : "failed", output: clip(out!), ...(toolOk ? {} : { error: clip(out!.split("\n")[0], 240) }) });
        messages.push({ role: "tool", tool_call_id: c.id, content: out! });
      }
      store.emit({ type: "run.step", botId: run.botId, runId: run.id, step: "subagent", detail: `iteration ${i + 1}` });
    }
    return "Sub-agent stopped at its step limit without a final report.";
  }
}
