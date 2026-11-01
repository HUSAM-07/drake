// App state: a tiny external store fed by REST loads and the realtime socket.
import { useRef, useSyncExternalStore } from "react";
import { toast as sonner } from "sonner";
import type { Approval, Attachment, BotSummary, Group, MemoryItem, ModelSelection, Notification, Project, RunFailure, RunRecord, ServerEvent, Span, Task } from "@shipwith/core";
import { getToastCategories } from "./notifyPrefs";
import { api, getToken, type Board, type Entry, type Me, type PendingNote, type ProjectInput, type SupabaseStatus } from "./api";

export interface Activity {
  step: string;
  detail?: string;
  at: number;
}

export interface State {
  me: Me | null;
  bots: Record<string, BotSummary>;
  messages: Record<string, Entry[]>;
  approvals: Approval[];
  runs: Record<string, RunRecord>;
  activity: Record<string, Activity | undefined>;
  /** The reply a bot's agent is writing, so far, by bot id; replaced by the finished message. */
  drafts: Record<string, { id: string; text: string } | undefined>;
  groups: Group[];
  groupMessages: Record<string, Entry[]>;
  projects: Project[];
  /** Live state of long tool calls (the migration card), by tool call id. */
  progress: Record<string, unknown>;
  /** Your notes waiting for a running agent's next step (the steering card), by bot id. */
  notes: Record<string, PendingNote[]>;
  /** Trace spans pushed live, by run id then span id (the trace page merges them over its load). */
  spans: Record<string, Record<string, Span>>;
  supabase: SupabaseStatus | null;
  /** Delegate boards by project id, loaded when a project page opens. */
  boards: Record<string, Board>;
  connected: boolean;
  toasts: { id: number; text: string; tone?: "ok" | "err" }[];
  lastMemory: MemoryItem | null;
  /** The notification center: newest first, the unread count, and whether older pages exist. */
  notifications: { items: Notification[]; unread: number; more: boolean; loaded: boolean };
  /** The model picker's ★ models, as `connectionId|model`, in the order they were starred (this browser). */
  favorites: string[];
  /** Models hidden from the picker in Settings → Models (`connectionId|model`, this browser). */
  hiddenModels: string[];
  /** Role failovers in a bot's current run, for the run status row. */
  failovers: Record<string, RunFailover[]>;
}

/** A run moved off a link that failed (a usage limit, a sign-out) onto the next link of its role. */
export interface RunFailover {
  runId: string;
  from: ModelSelection;
  to: ModelSelection | null;
  failure: RunFailure;
  at: number;
}

function saveKeys(key: string, keys: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(keys));
  } catch {
    // storage unavailable: it lasts for this visit
  }
}

const FAVORITES_KEY = "shipwith.models.favorites";
const HIDDEN_KEY = "shipwith.models.hidden";

function loadKeys(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

let state: State = {
  me: null,
  bots: {},
  messages: {},
  approvals: [],
  runs: {},
  activity: {},
  drafts: {},
  groups: [],
  groupMessages: {},
  projects: [],
  progress: {},
  notes: {},
  spans: {},
  supabase: null,
  boards: {},
  connected: false,
  toasts: [],
  lastMemory: null,
  notifications: { items: [], unread: 0, more: false, loaded: false },
  favorites: typeof localStorage === "undefined" ? [] : loadKeys(FAVORITES_KEY),
  hiddenModels: typeof localStorage === "undefined" ? [] : loadKeys(HIDDEN_KEY),
  failovers: {},
};

const listeners = new Set<() => void>();
function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  for (const l of listeners) l();
}
export const getState = () => state;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.is((a as any)[k], (b as any)[k])) return false;
  return true;
}

/** Selector hook. Derived values (e.g. Object.values) stay referentially stable while shallow-equal. */
export function useStore<T>(sel: (s: State) => T): T {
  const cache = useRef<{ value: T } | null>(null);
  return useSyncExternalStore(subscribe, () => {
    const value = sel(state);
    if (cache.current && shallowEqual(cache.current.value, value)) return cache.current.value;
    cache.current = { value };
    return value;
  });
}

export function toast(text: string, tone?: "ok" | "err") {
  if (tone === "err") sonner.error(text);
  else if (tone === "ok") sonner.success(text);
  else sonner(text);
}

function upsertEntry(list: Entry[] | undefined, e: Entry): Entry[] | undefined {
  if (!list) return list;
  const i = list.findIndex((x) => x.id === e.id || (x.id.startsWith("tmp_") && x.kind === "user" && e.kind === "user" && x.text === e.text));
  if (i >= 0) {
    const next = [...list];
    next[i] = e;
    return next;
  }
  return [...list, e];
}

/** Entries that arrived over the socket while the page was open (the chat blur-reveals these). */
export const freshIds = new Set<string>();

// ---------------------------------------------------------------- Delegate board

const boardTimers = new Map<string, ReturnType<typeof setTimeout>>();
const staggerTimers = new Map<string, ReturnType<typeof setTimeout>[]>();

function putBoard(board: Board) {
  set((s) => ({
    boards: { ...s.boards, [board.project.id]: board },
    projects: s.projects.map((p) => (p.id === board.project.id ? board.project : p)),
  }));
}

/**
 * Apply a fresh board. When several tasks leave Unassigned at once (Auto mode), reveal them one
 * at a time so each card visibly flies to its agent instead of all jumping together.
 */
function applyBoard(next: Board) {
  const pid = next.project.id;
  for (const t of staggerTimers.get(pid) ?? []) clearTimeout(t);
  staggerTimers.delete(pid);
  const prev = state.boards[pid];
  const was = new Map(prev?.tasks.map((t) => [t.id, t.status]) ?? []);
  const moved = next.tasks.filter((t) => was.get(t.id) === "unassigned" && t.status !== "unassigned");
  if (moved.length < 2) return putBoard(next);
  const held = new Map(prev!.tasks.map((t) => [t.id, t]));
  const withHeld = (released: number): Board => ({
    ...next,
    tasks: next.tasks.map((t) => (moved.indexOf(t) >= released ? held.get(t.id)! : t)),
  });
  putBoard(withHeld(1));
  staggerTimers.set(
    pid,
    moved.slice(1).map((_, i) => setTimeout(() => putBoard(withHeld(i + 2)), (i + 1) * 260)),
  );
}

/** Coalesce bursts of board.updated (one assignment can publish several) into one fetch. */
function refreshBoard(projectId: string, delay = 120) {
  clearTimeout(boardTimers.get(projectId));
  boardTimers.set(
    projectId,
    setTimeout(async () => {
      boardTimers.delete(projectId);
      try {
        applyBoard(await api.board(projectId));
      } catch {
        // The project was deleted (or we're offline): drop it.
        const list = await api.projects().catch(() => null);
        if (list) set((s) => ({ projects: list, boards: Object.fromEntries(Object.entries(s.boards).filter(([id]) => list.some((p) => p.id === id))) }));
      }
    }, delay),
  );
}

function patchTasks(projectId: string, fn: (tasks: Task[]) => Task[]) {
  const b = state.boards[projectId];
  if (b) set((s) => ({ boards: { ...s.boards, [projectId]: { ...b, tasks: fn(b.tasks) } } }));
}

/** Run a board change optimistically; on failure, say why and resync from the server. */
async function boardChange<T>(projectId: string, optimistic: (tasks: Task[]) => Task[], call: () => Promise<T>): Promise<T | null> {
  patchTasks(projectId, optimistic);
  try {
    const out = await call();
    refreshBoard(projectId, 0);
    return out;
  } catch (err) {
    toast((err as Error).message, "err");
    refreshBoard(projectId, 0);
    return null;
  }
}

const nextPos = (tasks: Task[], pred: (t: Task) => boolean) => Math.max(0, ...tasks.filter(pred).map((t) => t.position)) + 1;

export const board = {
  async loadProjects() {
    set({ projects: await api.projects() });
  },
  async load(projectId: string) {
    applyBoard(await api.board(projectId));
  },
  async createProject(b: ProjectInput) {
    const p = await api.createProject(b);
    set((s) => ({ projects: [...s.projects, p] }));
    return p;
  },
  async updateProject(id: string, b: ProjectInput) {
    set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, ...b } : p)) }));
    try {
      const p = await api.updateProject(id, b);
      set((s) => ({ projects: s.projects.map((x) => (x.id === id ? p : x)) }));
      refreshBoard(id, 0);
    } catch (err) {
      toast((err as Error).message, "err");
      await board.loadProjects();
    }
  },
  async deleteProject(id: string) {
    await api.deleteProject(id);
    set((s) => {
      const { [id]: _gone, ...boards } = s.boards;
      return { projects: s.projects.filter((p) => p.id !== id), boards, bots: Object.fromEntries(Object.entries(s.bots).map(([k, b]) => [k, b.projectId === id ? { ...b, projectId: null } : b])) };
    });
  },
  async addTask(projectId: string, title: string, body = "") {
    const tmp: Task = {
      id: `tmp_${Date.now().toString(36)}`,
      projectId,
      title,
      body,
      services: [],
      estimateMin: 15,
      estimating: true,
      status: "unassigned",
      botId: null,
      position: 1e9,
      runId: null,
      cost: null,
      summary: null,
      createdBy: "user",
      createdAt: Date.now(),
      startedAt: null,
      finishedAt: null,
    };
    return boardChange(projectId, (ts) => [...ts, tmp], () => api.createTask(projectId, { title, body }));
  },
  assign(projectId: string, task: Task, botId: string) {
    return boardChange(
      projectId,
      (ts) => ts.map((t) => (t.id === task.id ? { ...t, status: "queued", botId, position: nextPos(ts, (x) => x.botId === botId && x.status === "queued") } : t)),
      () => api.assignTask(task.id, botId),
    );
  },
  unassign(projectId: string, task: Task) {
    return boardChange(
      projectId,
      (ts) => ts.map((t) => (t.id === task.id ? { ...t, status: "unassigned", botId: null, position: nextPos(ts, (x) => x.status === "unassigned") } : t)),
      () => api.unassignTask(task.id),
    );
  },
  updateTask(projectId: string, id: string, b: { title?: string; body?: string; estimateMin?: number }) {
    return boardChange(projectId, (ts) => ts.map((t) => (t.id === id ? { ...t, ...b, estimating: b.estimateMin === undefined ? t.estimating : false } : t)), () => api.updateTask(id, b));
  },
  deleteTask(projectId: string, id: string) {
    return boardChange(projectId, (ts) => ts.filter((t) => t.id !== id), () => api.deleteTask(id));
  },
};

// ---------------------------------------------------------------- actions

export const actions = {
  /** Reload a bot's queued notes (on open, and whenever the server says they changed). */
  async loadNotes(botId: string) {
    const notes = await api.pendingNotes(botId).catch(() => null);
    if (notes) set((s) => ({ notes: { ...s.notes, [botId]: notes } }));
  },
  /** Take back a note the agent hasn't read yet. */
  async retractNote(botId: string, eventId: string) {
    set((s) => ({ notes: { ...s.notes, [botId]: (s.notes[botId] ?? []).filter((n) => n.id !== eventId) } }));
    await api.retractNote(botId, eventId).catch((err) => toast((err as Error).message, "err"));
    void actions.loadNotes(botId);
  },
  /** Interrupt now: stop the current run; the queued notes start the next one straight away. */
  async interrupt(botId: string) {
    const run = state.runs[botId];
    if (run && ["queued", "running", "waiting_approval"].includes(run.status)) await api.cancelRun(botId, run.id).catch((err) => toast((err as Error).message, "err"));
  },
  async boot() {
    // Projects first: loading them turns any old sidebar sections into projects before bots are read.
    const projects = await api.projects();
    const [me, bots, approvals, groups] = await Promise.all([api.me(), api.bots(), api.approvals(), api.groups()]);
    set({ me, bots: Object.fromEntries(bots.map((b) => [b.id, b])), approvals, groups, projects });
    actions.loadSupabase();
    notes.load().catch(() => {});
    connect();
  },
  async loadMessages(botId: string) {
    const list = await api.messages(botId);
    set((s) => ({ messages: { ...s.messages, [botId]: list } }));
  },
  /** The bot's latest run, for the chat header (live events keep it current after that). */
  async loadLatestRun(botId: string) {
    const [run] = await api.runs(botId, 1);
    if (run && !state.runs[botId]) set((s) => ({ runs: { ...s.runs, [botId]: run } }));
  },
  async loadOlder(botId: string) {
    const cur = state.messages[botId] ?? [];
    const first = cur.find((e) => e.seq != null);
    if (!first?.seq) return 0;
    const older = await api.messages(botId, { before: first.seq });
    set((s) => ({ messages: { ...s.messages, [botId]: [...older, ...(s.messages[botId] ?? [])] } }));
    return older.length;
  },
  async send(botId: string, text: string, attachments: Attachment[] = []) {
    const clientId = `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const tmp: Entry = {
      id: `tmp_${clientId}`,
      botId,
      thread: "dm",
      kind: "user",
      role: "user",
      text,
      attachments: attachments.length ? attachments : null,
      visible: true,
      surface: "web",
      createdAt: Date.now(),
    };
    set((s) => ({ messages: { ...s.messages, [botId]: [...(s.messages[botId] ?? []), tmp] } }));
    try {
      const r = await api.send(botId, text, clientId, attachments);
      set((s) => ({ messages: { ...s.messages, [botId]: upsertEntry(s.messages[botId], r.entry) ?? [r.entry] } }));
    } catch (err) {
      set((s) => ({ messages: { ...s.messages, [botId]: (s.messages[botId] ?? []).filter((e) => e.id !== tmp.id) } }));
      toast(`Couldn't send: ${(err as Error).message}`, "err");
    }
  },
  markRead(botId: string) {
    // Opening a chat also clears that bot's background notices (the server decides which).
    const notices = state.notifications.items.some((n) => n.botId === botId && !n.readAt && n.kind !== "approval");
    if (!state.bots[botId]?.unread && !notices) return;
    set((s) => ({ bots: { ...s.bots, [botId]: { ...s.bots[botId], unread: 0 } } }));
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "read", botId }));
    else api.read(botId).catch(() => {});
  },
  async decide(a: Approval, decision: "approve" | "reject") {
    const r = await api.decide(a.botId, a.id, decision);
    set((s) => ({ approvals: s.approvals.filter((x) => x.id !== a.id) }));
    toast(r.status === "approved" ? `Approved ${a.tool}` : r.status === "expired" ? "That approval had expired" : `Rejected ${a.tool}`, r.status === "approved" ? "ok" : undefined);
  },
  /** Rate a reply (null clears it): optimistic, rolled back if the server refuses. */
  async setFeedback(botId: string, entryId: string, value: "up" | "down" | null) {
    const patch = (v: "up" | "down" | null) =>
      set((s) => ({ messages: s.messages[botId] ? { ...s.messages, [botId]: s.messages[botId].map((e) => (e.id === entryId ? { ...e, feedback: v } : e)) } : s.messages }));
    const before = state.messages[botId]?.find((e) => e.id === entryId)?.feedback ?? null;
    patch(value);
    try {
      await api.feedback(botId, entryId, value);
    } catch (err) {
      patch(before);
      toast((err as Error).message, "err");
    }
  },
  upsertBot(b: BotSummary) {
    set((s) => ({ bots: { ...s.bots, [b.id]: { ...s.bots[b.id], ...b } } }));
  },
  removeBot(id: string) {
    set((s) => {
      const { [id]: _gone, ...rest } = s.bots;
      return { bots: rest };
    });
  },
  setGroups(groups: Group[]) {
    set({ groups });
  },
  async loadGroup(gid: string) {
    const list = await api.groupMessages(gid);
    set((s) => ({ groupMessages: { ...s.groupMessages, [gid]: list } }));
  },
  /** Stars or unstars a model in the picker (kept in this browser). */
  setFavorites(favorites: string[]) {
    set({ favorites });
    saveKeys(FAVORITES_KEY, favorites);
  },
  /** Hides or shows a model in the picker (Settings → Models, kept in this browser). */
  setHiddenModels(hiddenModels: string[]) {
    set({ hiddenModels });
    saveKeys(HIDDEN_KEY, hiddenModels);
  },
  setMe(me: Me) {
    set({ me });
  },
  loadSupabase() {
    api
      .supabase()
      .then((supabase) => set({ supabase }))
      .catch(() => {});
  },
  setSupabase(supabase: SupabaseStatus) {
    set({ supabase });
  },
};

// ---------------------------------------------------------------- notifications

const PAGE = 50;

function applyRead(ids: string[] | "all", at: number) {
  set((s) => {
    const items = s.notifications.items.map((n) => (!n.readAt && (ids === "all" || ids.includes(n.id)) ? { ...n, readAt: at } : n));
    const was = s.notifications.items.filter((n) => !n.readAt).length;
    const now = items.filter((n) => !n.readAt).length;
    return { notifications: { ...s.notifications, items, unread: ids === "all" ? 0 : Math.max(0, s.notifications.unread - (was - now)) } };
  });
}

export const notes = {
  async load() {
    const r = await api.notifications();
    set((s) => ({ notifications: { ...s.notifications, items: r.items, unread: r.unread, more: r.items.length >= PAGE, loaded: true } }));
  },
  async loadMore() {
    const last = state.notifications.items.at(-1);
    if (!last) return;
    const r = await api.notifications(last.createdAt);
    set((s) => ({ notifications: { ...s.notifications, items: [...s.notifications.items, ...r.items.filter((n) => !s.notifications.items.some((x) => x.id === n.id))], more: r.items.length >= PAGE } }));
  },
  async read(ids: string[]) {
    const fresh = ids.filter((id) => state.notifications.items.some((n) => n.id === id && !n.readAt));
    if (!fresh.length) return;
    applyRead(fresh, Date.now());
    await api.readNotifications({ ids: fresh }).catch(() => {});
  },
  async readAll() {
    applyRead("all", Date.now());
    await api.readNotifications({ all: true }).catch(() => {});
  },
};

// ---------------------------------------------------------------- realtime

type CodingServerEvent = Extract<ServerEvent, { type: "coding.updated" | "coding.event" | "runners.updated" | "task.updated" | "task.activity" }>;
const codingListeners = new Set<(e: CodingServerEvent) => void>();
/** Coding-agent events (task stages, agent activity, runners) for whichever views are open. */
export function onCodingEvent(fn: (e: CodingServerEvent) => void): () => void {
  codingListeners.add(fn);
  return () => void codingListeners.delete(fn);
}

let ws: WebSocket | null = null;
let retry = 0;
let pingTimer: ReturnType<typeof setInterval> | undefined;

function handle(e: ServerEvent) {
  switch (e.type) {
    case "message": {
      // A reply that streamed in as a draft is already on screen: no reveal animation.
      const streamed = e.entry.kind === "assistant" && !!state.drafts[e.botId];
      if ((e.entry.kind === "assistant" && !streamed) || e.entry.kind === "tool_call") freshIds.add(e.entry.id);
      set((s) => ({
        messages: s.messages[e.botId] ? { ...s.messages, [e.botId]: upsertEntry(s.messages[e.botId], e.entry)! } : s.messages,
        activity: e.entry.role === "assistant" && !e.entry.toolCalls ? { ...s.activity, [e.botId]: undefined } : s.activity,
        drafts: e.entry.kind === "assistant" ? { ...s.drafts, [e.botId]: undefined } : s.drafts,
      }));
      break;
    }
    case "message.draft":
      set((s) => ({ drafts: { ...s.drafts, [e.botId]: { id: e.id, text: e.text } } }));
      break;
    case "run.status": {
      const st = e.run.status;
      const status = st === "waiting_approval" ? "waiting" : st === "running" || st === "queued" ? "working" : st === "failed" ? "error" : "idle";
      set((s) => ({
        runs: { ...s.runs, [e.botId]: e.run },
        bots: s.bots[e.botId] ? { ...s.bots, [e.botId]: { ...s.bots[e.botId], status } } : s.bots,
        activity: status === "working" ? s.activity : { ...s.activity, [e.botId]: undefined },
        drafts: status === "working" ? s.drafts : { ...s.drafts, [e.botId]: undefined },
      }));
      break;
    }
    case "run.step": {
      const f = e.failover;
      set((s) => ({
        activity: { ...s.activity, [e.botId]: { step: e.step, detail: e.detail, at: Date.now() } },
        // Only this run's failovers are kept: an older run's are history.
        failovers: f ? { ...s.failovers, [e.botId]: [...(s.failovers[e.botId] ?? []).filter((x) => x.runId === e.runId), { runId: e.runId, from: f.from, to: f.to, failure: f.failure, at: Date.now() }] } : s.failovers,
      }));
      break;
    }
    case "approval.requested":
      set((s) => ({ approvals: [e.approval, ...s.approvals.filter((a) => a.id !== e.approval.id)] }));
      break;
    case "approval.resolved":
      set((s) => ({ approvals: s.approvals.filter((a) => a.id !== e.approval.id) }));
      break;
    case "bot.updated":
      set((s) => ({ bots: s.bots[e.bot.id] || "handle" in e.bot ? { ...s.bots, [e.bot.id]: { ...(s.bots[e.bot.id] ?? {}), ...e.bot } as BotSummary } : s.bots }));
      break;
    case "bot.deleted":
      actions.removeBot(e.botId);
      break;
    case "group.message":
      set((s) => ({ groupMessages: s.groupMessages[e.groupId] ? { ...s.groupMessages, [e.groupId]: upsertEntry(s.groupMessages[e.groupId], e.entry)! } : s.groupMessages }));
      break;
    case "messages.cleared":
      set((s) => ({ messages: { ...s.messages, [e.botId]: [] }, notes: { ...s.notes, [e.botId]: [] } }));
      break;
    case "message.removed":
      set((s) => ({ messages: s.messages[e.botId] ? { ...s.messages, [e.botId]: s.messages[e.botId].filter((m) => m.id !== e.entryId) } : s.messages }));
      break;
    case "inbox.updated":
      void actions.loadNotes(e.botId);
      break;
    case "tool.progress":
      set((s) => ({ progress: { ...s.progress, [e.toolCallId]: e.data } }));
      break;
    case "span":
      set((s) => {
        const runs = { ...s.spans, [e.runId]: { ...s.spans[e.runId], [e.span.id]: e.span } };
        // Only recent runs matter live; drop the oldest beyond 30.
        const ids = Object.keys(runs);
        if (ids.length > 30) delete runs[ids[0]];
        return { spans: runs };
      });
      break;
    case "board.updated":
      if (state.boards[e.projectId]) refreshBoard(e.projectId);
      else if (!state.projects.some((p) => p.id === e.projectId)) board.loadProjects().catch(() => {});
      break;
    case "task.updated":
    case "task.activity":
      for (const fn of codingListeners) fn(e);
      break;
    case "coding.updated":
    case "coding.event":
    case "runners.updated": {
      for (const fn of codingListeners) fn(e);
      // A runner coming or going connects or disconnects the Claude plan.
      const me = state.me;
      if (me)
        api
          .modelProviders()
          .then((providers) => actions.setMe({ ...me, providers }))
          .catch(() => {});
      break;
    }
    case "notification.created": {
      const fresh = !state.notifications.items.some((n) => n.id === e.notification.id);
      set((s) => (fresh ? { notifications: { ...s.notifications, items: [e.notification, ...s.notifications.items], unread: s.notifications.unread + (e.notification.readAt ? 0 : 1) } } : {}));
      // Pop up what you asked for, unless you're already looking at that agent's chat.
      const here = e.notification.botId && location.pathname === `/app/bot/${e.notification.botId}`;
      if (fresh && !here && document.visibilityState === "visible" && getToastCategories().includes(e.notification.category)) {
        const tone = e.notification.kind.endsWith(".failed") ? "err" : undefined;
        toast(e.notification.title, tone);
      }
      break;
    }
    case "notifications.read":
      applyRead(e.all ? "all" : e.ids, e.at);
      break;
    case "memory.written":
      set({ lastMemory: e.item });
      toast(`Memory saved · ${e.item.content.slice(0, 64)}`);
      break;
  }
}

function connect() {
  const token = getToken();
  if (!token || ws || connecting) return;
  connecting = true;
  // The token stays in a header: trade it for a 30-second, single-use ticket for the socket URL.
  api
    .socketTicket()
    .then(({ ticket }) => open(ticket))
    .catch(() => scheduleReconnect())
    .finally(() => (connecting = false));
}

let connecting = false;

function open(ticket: string) {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const sock = new WebSocket(`${proto}://${location.host}/api/realtime?ticket=${encodeURIComponent(ticket)}&client=web`);
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    set({ connected: true });
    pingTimer = setInterval(() => sock.readyState === WebSocket.OPEN && sock.send('{"type":"ping"}'), 25_000);
  };
  sock.onmessage = (m) => {
    try {
      handle(JSON.parse(m.data));
    } catch {
      // ignore malformed frames
    }
  };
  sock.onclose = () => {
    clearInterval(pingTimer);
    ws = null;
    set({ connected: false });
    scheduleReconnect();
  };
}

function scheduleReconnect() {
  if (!getToken()) return;
  {
    const delay = Math.min(15_000, 500 * 2 ** retry++);
    setTimeout(async () => {
      connect();
      // Resync anything missed while offline.
      try {
        const [bots, approvals, projects] = await Promise.all([api.bots(), api.approvals(), api.projects()]);
        set({ bots: Object.fromEntries(bots.map((b) => [b.id, b])), approvals, projects });
        notes.load().catch(() => {});
        for (const id of Object.keys(state.boards)) refreshBoard(id, 0);
        for (const id of Object.keys(state.messages)) actions.loadMessages(id).catch(() => {});
      } catch {
        // still offline
      }
    }, delay);
  }
}

export function disconnect() {
  ws?.close();
  ws = null;
}
