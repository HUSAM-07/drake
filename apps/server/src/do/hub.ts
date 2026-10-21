// AccountHub: one Durable Object per account. Fans realtime events out to every
// connected web/CLI client (hibernatable WebSockets) and owns group-chat threads.
import { DurableObject } from "cloudflare:workers";
import { id as newId, type ClientEvent, type ServerEvent, type TranscriptEntry } from "@shipwith/core";
import type { Env } from "../env";

interface GroupRow {
  id: string;
  name: string;
  bot_ids: string;
}

export class AccountHub extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS group_messages (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, group_id TEXT NOT NULL,
        author TEXT NOT NULL, author_kind TEXT NOT NULL, bot_id TEXT, text TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS gm_group ON group_messages(group_id, seq);
    `);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }

  private accountId(): string {
    return this.sql.exec<{ v: string }>(`SELECT v FROM kv WHERE k = 'account'`).toArray()[0]?.v ?? "";
  }

  async fetch(request: Request): Promise<Response> {
    const accountId = request.headers.get("x-shipwith-account") ?? "";
    if (accountId) this.sql.exec(`INSERT OR REPLACE INTO kv (k, v) VALUES ('account', ?)`, accountId);
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("expected websocket", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [request.headers.get("x-shipwith-client") ?? "web"]);
    server.send(JSON.stringify({ type: "hello", accountId, at: Date.now() } satisfies ServerEvent));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    let evt: ClientEvent;
    try {
      evt = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    } catch {
      return;
    }
    if (evt.type === "ping") ws.send(JSON.stringify({ type: "pong", at: Date.now() }));
    if (evt.type === "read" && evt.botId) {
      const owner = await this.env.DB.prepare(`SELECT account_id FROM bots WHERE id = ?`).bind(evt.botId).first<{ account_id: string }>();
      if (owner?.account_id === this.accountId()) await this.env.BOT.get(this.env.BOT.idFromName(evt.botId)).markRead();
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // already closed
    }
  }

  /** Broadcast an event to every connected client of this account. */
  async publish(event: ServerEvent): Promise<number> {
    const data = JSON.stringify(event);
    let n = 0;
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(data);
        n++;
      } catch {
        // dead socket; the runtime will close it
      }
    }
    return n;
  }

  async connections(): Promise<number> {
    return this.ctx.getWebSockets().length;
  }

  // ------------------------------------------------------------- groups

  async groupMessages(groupId: string, limit = 100): Promise<TranscriptEntry[]> {
    return this.sql
      .exec<any>(`SELECT * FROM group_messages WHERE group_id = ? ORDER BY seq DESC LIMIT ?`, groupId, limit)
      .toArray()
      .reverse()
      .map((r) => this.toEntry(r));
  }

  private toEntry(r: any): TranscriptEntry {
    return {
      id: r.id,
      botId: r.bot_id ?? "",
      thread: r.group_id,
      kind: r.author_kind === "user" ? "user" : "assistant",
      role: r.author_kind === "user" ? "user" : "assistant",
      text: r.text,
      author: r.author,
      surface: "web",
      visible: true,
      createdAt: r.created_at,
    };
  }

  /**
   * Post to a group thread. A human message wakes every member; a bot message wakes only
   * the members it @mentions (prevents bots from looping on each other forever).
   */
  async postGroupMessage(input: { accountId: string; groupId: string; author: string; authorKind: "user" | "bot"; botId?: string; text: string }): Promise<TranscriptEntry> {
    const group = await this.env.DB.prepare(`SELECT id, name, bot_ids FROM groups_ WHERE id = ? AND account_id = ?`)
      .bind(input.groupId, input.accountId)
      .first<GroupRow>();
    if (!group) throw new Error("group not found");
    const row = { id: newId("gm"), group_id: group.id, author: input.author, author_kind: input.authorKind, bot_id: input.botId ?? null, text: input.text, created_at: Date.now() };
    this.sql.exec(
      `INSERT INTO group_messages (id, group_id, author, author_kind, bot_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      row.id,
      row.group_id,
      row.author,
      row.author_kind,
      row.bot_id,
      row.text,
      row.created_at,
    );
    const entry = this.toEntry(row);
    await this.publish({ type: "group.message", groupId: group.id, entry });

    const memberIds = JSON.parse(group.bot_ids) as string[];
    const members = await this.env.DB.prepare(`SELECT id, handle FROM bots WHERE account_id = ? AND id IN (${memberIds.map(() => "?").join(",")})`)
      .bind(input.accountId, ...memberIds)
      .all<{ id: string; handle: string }>();
    const roster = (members.results ?? []).map((m) => `@${m.handle}`).join(", ");
    const targets = (members.results ?? []).filter((m) => {
      if (m.id === input.botId) return false;
      if (input.authorKind === "user") return true;
      return new RegExp(`@${m.handle}\\b`, "i").test(input.text);
    });
    await Promise.all(
      targets.map((m) =>
        this.env.BOT.get(this.env.BOT.idFromName(m.id)).wake({
          kind: input.authorKind === "user" ? "user_message" : "bot_message",
          text: `[group "${group.name}" · members ${roster}] ${input.authorKind === "user" ? "Human" : `@${input.author}`}: ${input.text}`,
          surface: "web",
          author: input.author,
          thread: group.id,
          replyTo: { kind: "group", groupId: group.id },
          dedupeKey: `group:${row.id}:${m.id}`,
        }),
      ),
    );
    return entry;
  }
}
