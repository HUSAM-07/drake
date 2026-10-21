// App state: a tiny external store fed by REST loads and the realtime socket.
import { useRef, useSyncExternalStore } from "react";
import type { Approval, Attachment, BotSummary, Group, MemoryItem, RunRecord, ServerEvent } from "@shipwith/core";
import { api, getToken, type Entry, type Me } from "./api";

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
  groups: Group[];
  groupMessages: Record<string, Entry[]>;
  connected: boolean;
  toasts: { id: number; text: string; tone?: "ok" | "err" }[];
  lastMemory: MemoryItem | null;
}

let state: State = {
  me: null,
  bots: {},
  messages: {},
  approvals: [],
  runs: {},
  activity: {},
  groups: [],
  groupMessages: {},
  connected: false,
  toasts: [],
  lastMemory: null,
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

let toastId = 0;
export function toast(text: string, tone?: "ok" | "err") {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts, { id, text, tone }] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3800);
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

// ---------------------------------------------------------------- actions

export const actions = {
  async boot() {
    const [me, bots, approvals, groups] = await Promise.all([api.me(), api.bots(), api.approvals(), api.groups()]);
    set({ me, bots: Object.fromEntries(bots.map((b) => [b.id, b])), approvals, groups });
    connect();
  },
  async loadMessages(botId: string) {
    const list = await api.messages(botId);
    set((s) => ({ messages: { ...s.messages, [botId]: list } }));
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
    if (!state.bots[botId]?.unread) return;
    set((s) => ({ bots: { ...s.bots, [botId]: { ...s.bots[botId], unread: 0 } } }));
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "read", botId }));
    else api.read(botId).catch(() => {});
  },
  async decide(a: Approval, decision: "approve" | "reject") {
    const r = await api.decide(a.botId, a.id, decision);
    set((s) => ({ approvals: s.approvals.filter((x) => x.id !== a.id) }));
    toast(r.status === "approved" ? `Approved ${a.tool}` : r.status === "expired" ? "That approval had expired" : `Rejected ${a.tool}`, r.status === "approved" ? "ok" : undefined);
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
  setMe(me: Me) {
    set({ me });
  },
};

// ---------------------------------------------------------------- realtime

let ws: WebSocket | null = null;
let retry = 0;
let pingTimer: ReturnType<typeof setInterval> | undefined;

function handle(e: ServerEvent) {
  switch (e.type) {
    case "message":
      set((s) => ({
        messages: s.messages[e.botId] ? { ...s.messages, [e.botId]: upsertEntry(s.messages[e.botId], e.entry)! } : s.messages,
        activity: e.entry.role === "assistant" && !e.entry.toolCalls ? { ...s.activity, [e.botId]: undefined } : s.activity,
      }));
      break;
    case "run.status": {
      const st = e.run.status;
      const status = st === "waiting_approval" ? "waiting" : st === "running" || st === "queued" ? "working" : st === "failed" ? "error" : "idle";
      set((s) => ({
        runs: { ...s.runs, [e.botId]: e.run },
        bots: s.bots[e.botId] ? { ...s.bots, [e.botId]: { ...s.bots[e.botId], status } } : s.bots,
        activity: status === "working" ? s.activity : { ...s.activity, [e.botId]: undefined },
      }));
      break;
    }
    case "run.step":
      set((s) => ({ activity: { ...s.activity, [e.botId]: { step: e.step, detail: e.detail, at: Date.now() } } }));
      break;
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
    case "memory.written":
      set({ lastMemory: e.item });
      toast(`Memory saved · ${e.item.content.slice(0, 64)}`);
      break;
  }
}

function connect() {
  const token = getToken();
  if (!token || ws) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const sock = new WebSocket(`${proto}://${location.host}/api/realtime?token=${encodeURIComponent(token)}&client=web`);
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
    if (!getToken()) return;
    const delay = Math.min(15_000, 500 * 2 ** retry++);
    setTimeout(async () => {
      connect();
      // Resync anything missed while offline.
      try {
        const [bots, approvals] = await Promise.all([api.bots(), api.approvals()]);
        set({ bots: Object.fromEntries(bots.map((b) => [b.id, b])), approvals });
        for (const id of Object.keys(state.messages)) actions.loadMessages(id).catch(() => {});
      } catch {
        // still offline
      }
    }, delay);
  };
}

export function disconnect() {
  ws?.close();
  ws = null;
}
