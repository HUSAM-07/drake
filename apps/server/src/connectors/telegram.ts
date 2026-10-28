// Telegram connector. Each account brings its own BotFather token; shipwith registers a
// webhook with a secret token. Chats link to the account with a one-time code.
import { approvalLabel, describeCron, id as newId, type Approval, type BotConfig } from "@shipwith/core";
import { randomCode } from "../crypto";
import type { Env } from "../env";
import { getConnector, linkFor, resolveLinkBot } from "./store";

export interface TelegramConfig {
  botToken: string;
  webhookSecret: string;
  username?: string;
}

export async function tg<T = any>(env: Env, token: string, method: string, body: unknown): Promise<T> {
  const base = (env.TELEGRAM_API_URL ?? "https://api.telegram.org").replace(/\/$/, "");
  const res = await fetch(`${base}/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json<{ ok: boolean; result: T; description?: string }>();
  if (!json.ok) throw new Error(`telegram ${method}: ${json.description ?? res.status}`);
  return json.result;
}

export function chunk(text: string, size = 4000): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > size) {
    let cut = rest.lastIndexOf("\n", size);
    if (cut < size / 2) cut = size;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest.trim()) out.push(rest);
  return out;
}

export async function telegramSend(env: Env, accountId: string, chatId: number | string, text: string, extra: Record<string, unknown> = {}): Promise<void> {
  const conn = await getConnector<TelegramConfig>(env, accountId, "telegram");
  if (!conn) return;
  const parts = chunk(text);
  for (let i = 0; i < parts.length; i++) {
    await tg(env, conn.config.botToken, "sendMessage", { chat_id: chatId, text: parts[i], ...(i === parts.length - 1 ? extra : {}) });
  }
}

export async function telegramApproval(env: Env, accountId: string, chatId: number | string, bot: BotConfig, a: Approval): Promise<void> {
  const args = JSON.stringify(a.args, null, 1).slice(0, 1500);
  await telegramSend(env, accountId, chatId, `${bot.emoji} ${bot.name} needs approval\n\nTool: ${a.tool}\n${args}\n\n${approvalLabel(a)}: ${a.reason}${a.unattended ? "\n(expires in ~10 min)" : ""}`, {
    reply_markup: {
      inline_keyboard: [
        [
          { text: "✅ Approve", callback_data: `apr|${a.botId}|${a.id}|a` },
          { text: "✖️ Reject", callback_data: `apr|${a.botId}|${a.id}|r` },
        ],
      ],
    },
  });
}

/** Configure: validate the token, register the webhook, return a deep link for linking a chat. */
export async function setupTelegram(env: Env, accountId: string, botToken: string) {
  const me = await tg<{ username: string; first_name: string }>(env, botToken, "getMe", {});
  const webhookSecret = randomCode(32);
  await tg(env, botToken, "setWebhook", {
    url: `${env.PUBLIC_URL.replace(/\/$/, "")}/hooks/telegram/${accountId}`,
    secret_token: webhookSecret,
    allowed_updates: ["message", "callback_query"],
  });
  await tg(env, botToken, "setMyCommands", {
    commands: [
      { command: "bots", description: "List your shipwith bots" },
      { command: "use", description: "Switch the active bot: /use <handle>" },
      { command: "routines", description: "Show the active bot's routines" },
      { command: "help", description: "How to use shipwith here" },
    ],
  }).catch(() => {});
  return { username: me.username, config: { botToken, webhookSecret, username: me.username } satisfies TelegramConfig };
}

export async function createLinkCode(env: Env, accountId: string, kind: "telegram" | "slack"): Promise<string> {
  const code = randomCode(8);
  await env.DB.prepare(`INSERT INTO link_codes (code, account_id, kind, created_at, expires_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(code, accountId, kind, Date.now(), Date.now() + 24 * 3600_000)
    .run();
  return code;
}

const HELP = `shipwith on Telegram
• Just type to talk to your active bot.
• /bots — list bots   • /use <handle> — switch bot
• /routines — the active bot's schedules
Approvals arrive here as buttons.`;

export async function handleTelegramUpdate(env: Env, accountId: string, update: any): Promise<void> {
  const conn = await getConnector<TelegramConfig>(env, accountId, "telegram");
  if (!conn) return;
  const token = conn.config.botToken;

  // Approval buttons
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat?.id;
    const link = chatId != null ? await linkFor(env, accountId, "telegram", String(chatId)) : null;
    const [kind, botId, approvalId, d] = String(cq.data ?? "").split("|");
    if (!link || kind !== "apr") {
      await tg(env, token, "answerCallbackQuery", { callback_query_id: cq.id, text: "Not linked." }).catch(() => {});
      return;
    }
    const owner = await env.DB.prepare(`SELECT account_id FROM bots WHERE id = ?`).bind(botId).first<{ account_id: string }>();
    if (owner?.account_id !== accountId) return;
    const a = await env.BOT.get(env.BOT.idFromName(botId)).resolveApproval(approvalId, d === "a" ? "approve" : "reject");
    await tg(env, token, "answerCallbackQuery", { callback_query_id: cq.id, text: a.status }).catch(() => {});
    if (cq.message) {
      await tg(env, token, "editMessageReplyMarkup", { chat_id: chatId, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      await tg(env, token, "sendMessage", { chat_id: chatId, text: `Approval ${a.status}.`, reply_to_message_id: cq.message.message_id }).catch(() => {});
    }
    return;
  }

  const msg = update.message;
  if (!msg || typeof msg.text !== "string") return;
  const chatId = String(msg.chat.id);
  const text: string = msg.text.trim();
  const from = msg.from?.username ? `@${msg.from.username}` : msg.from?.first_name ?? "telegram";
  let link = await linkFor(env, accountId, "telegram", chatId);

  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1]?.toUpperCase();
    if (link) return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: `Already linked. ${HELP}` }));
    if (!code) return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: "This is a private shipwith bot. Open Connect apps → Telegram in the shipwith web app and use the link it gives you." }));
    const row = await env.DB.prepare(`SELECT * FROM link_codes WHERE code = ? AND account_id = ? AND kind = 'telegram' AND expires_at > ?`).bind(code, accountId, Date.now()).first();
    if (!row) return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: "That link code is invalid or expired. Generate a new one in shipwith." }));
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM link_codes WHERE code = ?`).bind(code),
      env.DB.prepare(`INSERT INTO links (id, account_id, kind, external_id, label, created_at) VALUES (?, ?, 'telegram', ?, ?, ?)`).bind(newId("lnk"), accountId, chatId, from, Date.now()),
    ]);
    return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: `Linked to shipwith ✅\n\n${HELP}` }));
  }

  if (!link) {
    await tg(env, token, "sendMessage", { chat_id: chatId, text: "This chat isn't linked to a shipwith account yet. Use the link from shipwith → Connect apps." });
    return;
  }

  if (text === "/help") return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: HELP }));

  if (text === "/bots") {
    const bots = await env.DB.prepare(`SELECT id, handle, name, emoji FROM bots WHERE account_id = ? AND hidden = 0 ORDER BY pinned DESC, created_at`).bind(accountId).all<any>();
    const active = await resolveLinkBot(env, accountId, link);
    const lines = (bots.results ?? []).map((b: any) => `${b.id === active?.id ? "▶" : "  "} ${b.emoji} ${b.name} (@${b.handle})`);
    return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: lines.length ? `${lines.join("\n")}\n\nSwitch with /use <handle>` : "No bots yet — create one in shipwith." }));
  }

  if (text.startsWith("/use")) {
    const handle = text.split(/\s+/)[1]?.replace(/^@/, "");
    const b = handle ? await env.DB.prepare(`SELECT id, name, emoji FROM bots WHERE account_id = ? AND handle = ?`).bind(accountId, handle).first<any>() : null;
    if (!b) return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: "Usage: /use <handle> (see /bots)" }));
    await env.DB.prepare(`UPDATE links SET active_bot_id = ? WHERE id = ?`).bind(b.id, link.id).run();
    return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: `Now talking to ${b.emoji} ${b.name}.` }));
  }

  const bot = await resolveLinkBot(env, accountId, link);
  if (!bot) return void (await tg(env, token, "sendMessage", { chat_id: chatId, text: "You have no bots yet. Create one in the shipwith web app or CLI." }));
  const stub = env.BOT.get(env.BOT.idFromName(bot.id));

  if (text === "/routines") {
    const list = await stub.routines();
    return void (await tg(env, token, "sendMessage", {
      chat_id: chatId,
      text: list.length ? list.map((r) => `• ${r.name} — ${describeCron(r.cron)} (${r.tz})${r.enabled ? "" : " [off]"}`).join("\n") : "No routines.",
    }));
  }

  await tg(env, token, "sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
  await stub.postUserMessage({
    text,
    surface: "telegram",
    author: from,
    replyTo: { kind: "telegram", chatId, messageId: msg.message_id },
    dedupeKey: `tg:${accountId}:${update.update_id}`,
  });
}
