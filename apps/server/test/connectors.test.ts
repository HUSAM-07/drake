// Today's credential store (the `connectors` table): AES-GCM at rest, public fields apart, and the
// inbound-event dedupe beside it. P1's `connections` replace it and backfill from it, so these are
// the guarantees that move with them.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { decryptJson, encryptJson, requireSecret } from "../src/crypto";
import { getConnector, once, putConnector } from "../src/connectors/store";
import { signUp } from "./client";

const SECRET = { key: "sk-very-secret-value-0001", nested: { token: "xoxb-nested" } };

describe("connectors store", () => {
  it("encrypts the config at rest and keeps public fields readable", async () => {
    const u = await signUp();
    await putConnector(env, u.account.id, "llm:anthropic", SECRET, { last4: "0001" });
    const row = await env.DB.prepare(`SELECT config_enc, public FROM connectors WHERE account_id = ? AND kind = ?`).bind(u.account.id, "llm:anthropic").first<{ config_enc: string; public: string }>();
    expect(row!.config_enc).not.toContain("sk-very-secret");
    expect(row!.config_enc).not.toContain("xoxb");
    expect(row!.config_enc).toMatch(/^[\w-]{16}\.[\w-]+$/); // iv.ciphertext, base64url
    expect(JSON.parse(row!.public)).toEqual({ last4: "0001" });
    expect(await getConnector(env, u.account.id, "llm:anthropic")).toEqual({ config: SECRET, public: { last4: "0001" } });
  });

  it("a fresh IV per write: the same config never encrypts the same way twice", async () => {
    const a = await encryptJson(env.ENCRYPTION_KEY, SECRET);
    const b = await encryptJson(env.ENCRYPTION_KEY, SECRET);
    expect(a).not.toBe(b);
    expect(await decryptJson(env.ENCRYPTION_KEY, a)).toEqual(SECRET);
  });

  it("can't be read with another key, and refuses to run without one", async () => {
    const sealed = await encryptJson(env.ENCRYPTION_KEY, SECRET);
    await expect(decryptJson("some-other-key", sealed)).rejects.toThrow();
    expect(() => requireSecret({})).toThrow(/ENCRYPTION_KEY is not set/);
    await expect(encryptJson(undefined, SECRET)).rejects.toThrow(/ENCRYPTION_KEY/);
  });

  it("upserts one row per account and kind", async () => {
    const u = await signUp();
    await putConnector(env, u.account.id, "slack", { botToken: "xoxb-1" }, { team: "A" });
    await putConnector(env, u.account.id, "slack", { botToken: "xoxb-2" }, { team: "B" });
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM connectors WHERE account_id = ? AND kind = 'slack'`).bind(u.account.id).first<{ n: number }>();
    expect(n!.n).toBe(1);
    expect(await getConnector(env, u.account.id, "slack")).toEqual({ config: { botToken: "xoxb-2" }, public: { team: "B" } });
  });

  it("is scoped to the account", async () => {
    const a = await signUp();
    const b = await signUp();
    await putConnector(env, a.account.id, "telegram", { botToken: "1:abc" }, { username: "a_bot" });
    expect(await getConnector(env, b.account.id, "telegram")).toBeNull();
  });

  it("the API lists connectors by their public fields only, and deletes them", async () => {
    const u = await signUp();
    await putConnector(env, u.account.id, "telegram", { botToken: "123:secret-token" }, { username: "duck_bot" });
    const listed = await u.api("GET", "/api/connectors");
    expect(listed.json.telegram).toMatchObject({ configured: true, username: "duck_bot", links: [], webhookUrl: `http://localhost:8787/hooks/telegram/${u.account.id}` });
    expect(listed.json.slack).toMatchObject({ configured: false });
    expect(JSON.stringify(listed.json)).not.toContain("secret-token");
    expect((await u.api("DELETE", "/api/connectors/telegram")).json).toEqual({ ok: true });
    expect(await getConnector(env, u.account.id, "telegram")).toBeNull();
  });
});

describe("once (webhook retry dedupe)", () => {
  it("does the work once per key", async () => {
    let runs = 0;
    expect(await once(env, "test:dup", async () => runs++)).toBe("done");
    expect(await once(env, "test:dup", async () => runs++)).toBe("duplicate");
    expect(runs).toBe(1);
  });

  it("releases the key when the work fails, so the retry is processed", async () => {
    await expect(once(env, "test:fail", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await once(env, "test:fail", async () => {})).toBe("done");
  });
});
