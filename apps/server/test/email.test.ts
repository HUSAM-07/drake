// Email updates: opt-in per category, a once-a-day digest, and a signed one-click unsubscribe.
// Sends go to a recording fake of the EMAIL binding; nothing leaves the test.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { sendDigests, unsubscribeUrl } from "../src/email";
import type { Env } from "../src/env";
import { notify } from "../src/notifications";
import { call, signUp } from "./client";

function fakeEmail() {
  const sent: EmailMessageBuilder[] = [];
  const binding = {
    async send(m: EmailMessageBuilder) {
      sent.push(m);
      return { messageId: `msg-${sent.length}` };
    },
  } as unknown as SendEmail;
  // An https PUBLIC_URL so the List-Unsubscribe headers are added, as in production.
  return { sent, env: { ...(env as unknown as Env), EMAIL: binding, EMAIL_FROM: "updates@shipwith.test", PUBLIC_URL: "https://app.shipwith.test" } as Env };
}

const noPublish = async () => {};
const HOUR = 3_600_000;

async function withEmail(prefs: unknown, extra: Record<string, unknown> = {}) {
  const u = await signUp();
  const r = await u.api("PATCH", "/api/settings", { email: prefs, ...extra });
  expect(r.status).toBe(200);
  return u;
}

describe("email settings", () => {
  it("keeps only known categories and a whole hour", async () => {
    const u = await signUp();
    const r = await u.api("PATCH", "/api/settings", { email: { instant: ["needs_you", "bogus", "updates"], digestHour: 25 } });
    expect(r.json.email).toEqual({ instant: ["needs_you", "updates"], digestHour: null });
    const r2 = await u.api("PATCH", "/api/settings", { email: { instant: [], digestHour: 8 } });
    expect(r2.json.email).toEqual({ instant: [], digestHour: 8 });
    expect(r2.json.timezone).toBe("UTC"); // other settings untouched
  });
});

describe("instant email", () => {
  it("emails only the categories turned on, once per notice", async () => {
    const u = await withEmail({ instant: ["needs_you"], digestHour: null });
    const f = fakeEmail();
    await notify(f.env, u.account.id, { kind: "approval", title: "Primary needs your approval", body: "Run `rm -rf build`?", link: "/app/bot/bot_1" }, noPublish);
    await notify(f.env, u.account.id, { kind: "task.done", title: "Primary finished a task", body: "Done." }, noPublish);
    expect(f.sent).toHaveLength(1);
    const m = f.sent[0]!;
    expect(m.to).toBe(u.email);
    expect(m.from).toEqual({ email: "updates@shipwith.test", name: "shipwith" });
    expect(m.subject).toBe("Primary needs your approval");
    expect(m.text).toContain("https://app.shipwith.test/app/bot/bot_1");
    expect(m.html).toContain("Run `rm -rf build`?");
    expect(m.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(m.headers?.["List-Unsubscribe"]).toMatch(/^<https:\/\/app\.shipwith\.test\/api\/email\/unsubscribe\?a=.+&s=[0-9a-f]{64}>$/);

    // A durable retry of the same notice is a no-op: no second email.
    await notify(f.env, u.account.id, { id: "ntf_retry", kind: "approval", title: "Again", body: "" }, noPublish);
    await notify(f.env, u.account.id, { id: "ntf_retry", kind: "approval", title: "Again", body: "" }, noPublish);
    expect(f.sent).toHaveLength(2);
  });

  it("escapes what agents wrote", async () => {
    const u = await withEmail({ instant: ["updates"], digestHour: null });
    const f = fakeEmail();
    await notify(f.env, u.account.id, { kind: "message", title: "<script>x</script>", body: `<img src=x onerror="y">` }, noPublish);
    expect(f.sent[0]!.html).not.toContain("<script>");
    expect(f.sent[0]!.html).not.toContain("<img");
    expect(f.sent[0]!.html).toContain("&lt;script&gt;");
  });

  it("holds all but Needs you during quiet hours", async () => {
    const hour = new Date().getUTCHours();
    const u = await withEmail({ instant: ["needs_you", "updates"], digestHour: null }, { quietHours: { start: hour, end: (hour + 2) % 24 } });
    const f = fakeEmail();
    await notify(f.env, u.account.id, { kind: "task.done", title: "Finished", body: "" }, noPublish);
    await notify(f.env, u.account.id, { kind: "run.failed", title: "Failed", body: "" }, noPublish);
    expect(f.sent.map((m) => m.subject)).toEqual(["Failed"]);
  });

  it("does nothing when the binding isn't configured", async () => {
    const u = await withEmail({ instant: ["needs_you"], digestHour: null });
    const n = await notify({ ...(env as unknown as Env), EMAIL: undefined }, u.account.id, { kind: "approval", title: "x" }, noPublish);
    expect(n?.title).toBe("x"); // the bell still gets it
  });
});

describe("daily digest", () => {
  it("sends once at the chosen local hour, with the unread notices", async () => {
    const hour = new Date().getUTCHours();
    const u = await withEmail({ instant: [], digestHour: hour });
    const quiet = await withEmail({ instant: [], digestHour: (hour + 3) % 24 });
    const f = fakeEmail();
    for (const id of [u.account.id, quiet.account.id]) {
      await notify(f.env, id, { kind: "approval", title: "Approve the deploy", body: "" }, noPublish);
      await notify(f.env, id, { kind: "routine.done", title: "Morning brief ran", body: "3 new issues" }, noPublish);
    }
    expect(f.sent).toHaveLength(0); // instant is off

    const now = Date.now();
    await sendDigests(f.env, now);
    const mine = f.sent.filter((m) => m.to === u.email);
    expect(mine).toHaveLength(1);
    expect(f.sent.some((m) => m.to === quiet.email)).toBe(false); // not their hour
    expect(mine[0]!.subject).toBe("2 updates from your agents");
    expect(mine[0]!.text).toMatch(/Needs you \(1\)[\s\S]*Approve the deploy[\s\S]*Scheduled \(1\)[\s\S]*Morning brief ran: 3 new issues/);

    // The next cron run in the same hour doesn't send it again.
    await sendDigests(f.env, now + 15 * 60_000);
    expect(f.sent.filter((m) => m.to === u.email)).toHaveLength(1);
    // The next day it does, with only what arrived since.
    await notify(f.env, u.account.id, { kind: "task.done", title: "Shipped the fix", body: "" }, noPublish);
    await sendDigests(f.env, now + 24 * HOUR);
    const next = f.sent.filter((m) => m.to === u.email);
    expect(next).toHaveLength(2);
    expect(next[1]!.subject).toBe("1 update from your agents");
  });

  it("skips a day with nothing unread", async () => {
    const u = await withEmail({ instant: [], digestHour: new Date().getUTCHours() });
    const f = fakeEmail();
    await notify(f.env, u.account.id, { kind: "task.done", title: "Seen already", body: "" }, noPublish);
    const now = Date.now();
    await env.DB.prepare(`UPDATE notifications SET read_at = ? WHERE account_id = ?`).bind(now, u.account.id).run();
    await sendDigests(f.env, now);
    expect(f.sent.filter((m) => m.to === u.email)).toHaveLength(0);
  });
});

describe("unsubscribe", () => {
  it("refuses a forged link", async () => {
    const u = await withEmail({ instant: ["needs_you"], digestHour: 9 });
    const r = await call("POST", `/api/email/unsubscribe?a=${u.account.id}&s=${"0".repeat(64)}`);
    expect(r.status).toBe(400);
    expect((await u.api("GET", "/api/settings")).json.email).toEqual({ instant: ["needs_you"], digestHour: 9 });
  });

  it("shows a button on GET and turns email off on POST", async () => {
    const u = await withEmail({ instant: ["needs_you", "updates"], digestHour: 9 });
    const url = new URL(await unsubscribeUrl(env as unknown as Env, u.account.id));
    const page = await call("GET", `${url.pathname}${url.search}`);
    expect(page.status).toBe(200);
    expect(page.json).toContain("Turn off email updates");
    expect((await u.api("GET", "/api/settings")).json.email.instant).toHaveLength(2); // a GET (link scanner) changes nothing

    const done = await call("POST", `${url.pathname}${url.search}`, { body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect(done.status).toBe(200);
    expect((await u.api("GET", "/api/settings")).json).toMatchObject({ timezone: "UTC", email: { instant: [], digestHour: null } });
  });
});

describe("test email", () => {
  it("sends to the account's own address through the binding", async () => {
    const u = await signUp();
    const r = await u.api("POST", "/api/email/test");
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, to: u.email });
  });
});
