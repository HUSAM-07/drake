// Delivery: route bot output to the right surfaces.
//  - replies go back to where the wake came from (telegram chat, slack thread, group, web/cli)
//  - proactive send_to_user goes to the web inbox (always) plus linked connectors,
//    respecting quiet hours unless urgent
import type { Approval, BotConfig, ReplyTarget } from "@shipwith/core";
import type { AccountSettings, Env } from "../env";
import { slackApproval, slackSend } from "./slack";
import { telegramApproval, telegramSend } from "./telegram";

function header(bot: BotConfig): string {
  return `${bot.emoji} ${bot.name}`;
}

export async function deliverReply(env: Env, bot: BotConfig, text: string, target: ReplyTarget | null, thread: string): Promise<void> {
  if (!target) return;
  switch (target.kind) {
    case "telegram":
      await telegramSend(env, bot.accountId, target.chatId, `${header(bot)}\n\n${text}`);
      return;
    case "slack":
      await slackSend(env, bot.accountId, target.channel, `*${header(bot)}*\n${text}`, target.threadTs);
      return;
    case "group":
      await env.HUB.get(env.HUB.idFromName(bot.accountId)).postGroupMessage({
        accountId: bot.accountId,
        groupId: target.groupId || thread,
        author: bot.handle,
        authorKind: "bot",
        botId: bot.id,
        text,
      });
      return;
    default:
      return; // web + cli read the transcript over the realtime socket
  }
}

async function settings(env: Env, accountId: string): Promise<AccountSettings> {
  const row = await env.DB.prepare(`SELECT settings FROM accounts WHERE id = ?`).bind(accountId).first<{ settings: string }>();
  try {
    return JSON.parse(row?.settings ?? "{}");
  } catch {
    return {};
  }
}

export function inQuietHours(qh: AccountSettings["quietHours"], tz: string, at = Date.now()): boolean {
  if (!qh) return false;
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date(at))) % 24;
  return qh.start <= qh.end ? hour >= qh.start && hour < qh.end : hour >= qh.start || hour < qh.end;
}

export async function deliverProactive(
  env: Env,
  bot: BotConfig,
  text: string,
  urgency: "low" | "normal" | "urgent",
  ctx: { thread: string; replyTo: ReplyTarget | null; humanInitiated: boolean },
): Promise<{ delivered: string[] }> {
  const delivered = ["web"];
  // In a conversation that came from a connector, answer there.
  if (ctx.replyTo && ctx.replyTo.kind !== "web" && ctx.replyTo.kind !== "cli") {
    await deliverReply(env, bot, text, ctx.replyTo, ctx.thread);
    delivered.push(ctx.replyTo.kind);
    if (ctx.humanInitiated || ctx.replyTo.kind === "group") return { delivered };
  }
  if (ctx.thread !== "dm") return { delivered };

  const s = await settings(env, bot.accountId);
  if (urgency !== "urgent" && inQuietHours(s.quietHours ?? null, bot.timezone)) {
    delivered.push("(connectors held: quiet hours)");
    return { delivered };
  }
  if (urgency === "low") return { delivered };
  const links = await env.DB.prepare(`SELECT kind, external_id, active_bot_id FROM links WHERE account_id = ? AND proactive = 1`)
    .bind(bot.accountId)
    .all<{ kind: string; external_id: string; active_bot_id: string | null }>();
  for (const l of links.results ?? []) {
    try {
      if (l.kind === "telegram" && s.proactive?.telegram !== false && !(ctx.replyTo?.kind === "telegram" && String(ctx.replyTo.chatId) === l.external_id)) {
        await telegramSend(env, bot.accountId, l.external_id, `${header(bot)}\n\n${text}`);
        delivered.push("telegram");
      }
      // Slack channels only get proactive messages from the bot bound to them.
      if (l.kind === "slack" && s.proactive?.slack !== false && l.active_bot_id === bot.id && !(ctx.replyTo?.kind === "slack" && ctx.replyTo.channel === l.external_id)) {
        await slackSend(env, bot.accountId, l.external_id, `*${header(bot)}*\n${text}`);
        delivered.push("slack");
      }
    } catch (err) {
      console.error("proactive delivery failed", l.kind, err);
    }
  }
  return { delivered: [...new Set(delivered)] };
}

export async function notifyApproval(env: Env, bot: BotConfig, a: Approval, replyTo: ReplyTarget | null): Promise<void> {
  try {
    if (replyTo?.kind === "telegram") return await telegramApproval(env, bot.accountId, replyTo.chatId, bot, a);
    if (replyTo?.kind === "slack") return await slackApproval(env, bot.accountId, replyTo.channel, replyTo.threadTs, bot, a);
    // Unattended work: ping linked Telegram chats so the 10-minute window isn't missed.
    if (a.unattended) {
      const links = await env.DB.prepare(`SELECT external_id FROM links WHERE account_id = ? AND kind = 'telegram' AND proactive = 1`).bind(bot.accountId).all<{ external_id: string }>();
      for (const l of links.results ?? []) await telegramApproval(env, bot.accountId, l.external_id, bot, a);
    }
  } catch (err) {
    console.error("approval notification failed", err);
  }
}
