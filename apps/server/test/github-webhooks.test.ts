// POST /hooks/github: GitHub's HMAC signature, event parsing, installation bookkeeping and
// once-per-delivery processing. The signature is computed here the way GitHub does it.
import { env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { hmacSha256Hex } from "../src/crypto";
import { BASE, signUp } from "./client";

async function deliver(event: string, payload: unknown, opts: { secret?: string; signature?: string | null; delivery?: string; raw?: string } = {}) {
  const raw = opts.raw ?? JSON.stringify(payload);
  const signature = opts.signature === undefined ? `sha256=${await hmacSha256Hex(opts.secret ?? env.GITHUB_WEBHOOK_SECRET!, raw)}` : opts.signature;
  const res = await SELF.fetch(`${BASE}/hooks/github`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-github-event": event, ...(signature ? { "x-hub-signature-256": signature } : {}), ...(opts.delivery ? { "x-github-delivery": opts.delivery } : {}) },
    body: raw,
  });
  const text = await res.text();
  let json: any = text;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}

async function linkInstallation(installationId: string) {
  const u = await signUp();
  await env.DB.prepare(`INSERT INTO scm_installations (installation_id, provider, account_id, account_login, created_at) VALUES (?, 'github', ?, 'acme', ?)`).bind(installationId, u.account.id, Date.now()).run();
  return u;
}

const installed = (id: string) => env.DB.prepare(`SELECT account_id FROM scm_installations WHERE installation_id = ?`).bind(id).first();
const prClosed = (installation: string) => ({ action: "closed", installation: { id: Number(installation) }, repository: { full_name: "acme/todo" }, pull_request: { number: 7, merged: true, merge_commit_sha: "abc123", head: { ref: "shipwith/dark-mode" } } });

describe("signature", () => {
  it("refuses a missing, malformed or wrong signature", async () => {
    expect((await deliver("ping", {}, { signature: null })).status).toBe(401);
    expect((await deliver("ping", {}, { signature: "sha1=deadbeef" })).status).toBe(401);
    expect((await deliver("ping", {}, { secret: "not-our-secret" })).status).toBe(401);
  });

  it("refuses a body changed after signing", async () => {
    const raw = JSON.stringify(prClosed("1"));
    const signature = `sha256=${await hmacSha256Hex(env.GITHUB_WEBHOOK_SECRET!, raw)}`;
    expect((await deliver("pull_request", null, { raw: raw.replace("acme/todo", "evil/todo"), signature })).status).toBe(401);
  });

  it("accepts a correctly signed delivery", async () => {
    expect((await deliver("ping", { zen: "Keep it logically awesome." })).json).toEqual({ ok: true, ignored: true });
  });

  it("rejects a signed body that isn't JSON", async () => {
    expect((await deliver("ping", null, { raw: "not json" })).status).toBe(400);
  });
});

describe("events", () => {
  it("ignores event types and actions shipwith doesn't act on", async () => {
    expect((await deliver("push", { ref: "refs/heads/main" })).json).toEqual({ ok: true, ignored: true });
    expect((await deliver("pull_request", { ...prClosed("1"), action: "opened" })).json).toEqual({ ok: true, ignored: true });
    expect((await deliver("pull_request_review", { action: "dismissed", installation: { id: 1 } })).json).toEqual({ ok: true, ignored: true });
  });

  it("an uninstall or suspension releases the installation", async () => {
    await linkInstallation("901");
    await linkInstallation("902");
    expect((await deliver("installation", { action: "deleted", installation: { id: 901, account: { login: "acme" } } })).json).toEqual({ ok: true });
    expect((await deliver("installation", { action: "suspend", installation: { id: 902, account: { login: "acme" } } })).json).toEqual({ ok: true });
    expect(await installed("901")).toBeNull();
    expect(await installed("902")).toBeNull();
  });

  it("a new installation event doesn't link anything by itself (the verified callback does)", async () => {
    expect((await deliver("installation", { action: "created", installation: { id: 903, account: { login: "acme" } } })).json).toEqual({ ok: true });
    expect(await installed("903")).toBeNull();
  });

  it("events for an installation no account owns are acknowledged and dropped", async () => {
    expect((await deliver("pull_request", prClosed("904"), { delivery: "d-unowned-0001" })).json).toEqual({ ok: true });
    expect(await env.DB.prepare(`SELECT 1 FROM inbound_seen WHERE key = ?`).bind("gh:d-unowned-0001").first()).toBeNull();
  });

  it("a linked installation's PR and review events reach its account, once per delivery", async () => {
    await linkInstallation("905");
    expect((await deliver("pull_request", prClosed("905"), { delivery: "d-closed-0001" })).json).toEqual({ ok: true });
    expect((await deliver("pull_request", prClosed("905"), { delivery: "d-closed-0001" })).json).toEqual({ ok: true, duplicate: true });
    const review = { action: "submitted", installation: { id: 905 }, repository: { full_name: "acme/todo" }, pull_request: { number: 7 }, review: { state: "changes_requested", body: "Rename it", user: { login: "ada" }, author_association: "OWNER" } };
    expect((await deliver("pull_request_review", review, { delivery: "d-review-0001" })).json).toEqual({ ok: true });
    expect(await env.DB.prepare(`SELECT 1 FROM inbound_seen WHERE key = ?`).bind("gh:d-review-0001").first()).not.toBeNull();
  });
});
