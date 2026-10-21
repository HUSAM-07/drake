// Google connector: one Google account per shipwith account, used by the Gmail / Drive / Docs
// tools. OAuth runs server-side (confidential client). The refresh token is stored encrypted
// as the "google" connector and access tokens are refreshed on demand.
//
// CSRF: `state` is HMAC-signed and carries the account id, and it must match a nonce cookie
// set on the browser that started the flow, so nobody can attach their Google account to
// someone else's shipwith account (or the reverse) with a crafted link.
import type { GoogleToolName } from "@shipwith/core";
import { b64url, fromB64url, hmacSha256Hex, randomToken, timingSafeEqual } from "../crypto";
import type { Env } from "../env";
import { getConnector, putConnector } from "./store";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/documents",
];

export const STATE_COOKIE = "shipwith_google_oauth";

interface GoogleConfig {
  refreshToken: string;
  accessToken: string;
  expiresAt: number;
}

/** Endpoints, overridable with GOOGLE_TEST_BASE so the e2e suite can use a local fake. */
function endpoints(env: Env) {
  const t = env.GOOGLE_TEST_BASE?.replace(/\/$/, "");
  return {
    auth: t ? `${t}/auth` : "https://accounts.google.com/o/oauth2/v2/auth",
    token: t ? `${t}/token` : "https://oauth2.googleapis.com/token",
    revoke: t ? `${t}/revoke` : "https://oauth2.googleapis.com/revoke",
    userinfo: t ? `${t}/userinfo` : "https://openidconnect.googleapis.com/v1/userinfo",
    gmail: t ? `${t}/gmail/v1/users/me` : "https://gmail.googleapis.com/gmail/v1/users/me",
    drive: t ? `${t}/drive/v3` : "https://www.googleapis.com/drive/v3",
    docs: t ? `${t}/docs/v1` : "https://docs.googleapis.com/v1",
  };
}

export const googleAvailable = (env: Env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const redirectUri = (env: Env) => `${env.PUBLIC_URL.replace(/\/$/, "")}/api/google/oauth/callback`;
const stateKey = (env: Env) => `google-state:${env.ENCRYPTION_KEY ?? "drake-dev-insecure-key"}`;

// ---------------------------------------------------------------- OAuth

export async function startGoogleAuth(env: Env, accountId: string): Promise<{ url: string; nonce: string }> {
  const nonce = randomToken(16);
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ a: accountId, n: nonce, e: Date.now() + 10 * 60_000 })));
  const state = `${payload}.${await hmacSha256Hex(stateKey(env), payload)}`;
  const url = new URL(endpoints(env).auth);
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(env),
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent", // always return a refresh token, even on reconnect
    include_granted_scopes: "true",
    state,
  }).toString();
  return { url: url.toString(), nonce };
}

/** Validates state + cookie nonce. Returns the account id the flow belongs to, or null. */
export async function verifyGoogleState(env: Env, state: string, cookieNonce: string | undefined): Promise<string | null> {
  const [payload, sig] = state.split(".");
  if (!payload || !sig || !cookieNonce || !timingSafeEqual(await hmacSha256Hex(stateKey(env), payload), sig)) return null;
  try {
    const s = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { a: string; n: string; e: number };
    return s.e > Date.now() && timingSafeEqual(s.n, cookieNonce) ? s.a : null;
  } catch {
    return null;
  }
}

async function tokenRequest(env: Env, params: Record<string, string>) {
  const res = await fetch(endpoints(env).token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, ...params }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new GoogleAuthError(json.error ?? `token_${res.status}`, json.error_description ?? "Google token request failed");
  return json as typeof json & { access_token: string };
}

class GoogleAuthError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Finishes the flow: trades the code for tokens and stores them for the account. */
export async function completeGoogleAuth(env: Env, accountId: string, code: string): Promise<{ email: string }> {
  const t = await tokenRequest(env, { code, grant_type: "authorization_code", redirect_uri: redirectUri(env) });
  if (!t.refresh_token) throw new Error("Google didn't return a refresh token. Remove shipwith at myaccount.google.com/permissions and connect again.");
  const info = (await (await fetch(endpoints(env).userinfo, { headers: { authorization: `Bearer ${t.access_token}` } })).json()) as { email?: string };
  const granted = (t.scope ?? "").split(" ");
  const pub = {
    email: info.email ?? "",
    gmail: granted.some((s) => s.includes("gmail")),
    drive: granted.some((s) => s.endsWith("drive.file")),
    docs: granted.some((s) => s.endsWith("documents")),
  };
  await putConnector(env, accountId, "google", { refreshToken: t.refresh_token, accessToken: t.access_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 } satisfies GoogleConfig, pub);
  return { email: pub.email };
}

export async function disconnectGoogle(env: Env, accountId: string): Promise<void> {
  const row = await getConnector<GoogleConfig>(env, accountId, "google").catch(() => null);
  if (row) await fetch(`${endpoints(env).revoke}?token=${encodeURIComponent(row.config.refreshToken)}`, { method: "POST" }).catch(() => {});
  await env.DB.prepare(`DELETE FROM connectors WHERE account_id = ? AND kind = 'google'`).bind(accountId).run();
}

const notConnected = (env: Env) => `Google isn't connected for this account. Ask the user to connect it at ${env.PUBLIC_URL.replace(/\/$/, "")}/app/connect, then try again.`;

async function accessToken(env: Env, accountId: string): Promise<string | null> {
  const row = await getConnector<GoogleConfig>(env, accountId, "google");
  if (!row) return null;
  const c = row.config;
  if (c.expiresAt - 60_000 > Date.now()) return c.accessToken;
  try {
    const t = await tokenRequest(env, { refresh_token: c.refreshToken, grant_type: "refresh_token" });
    await putConnector(env, accountId, "google", { ...c, accessToken: t.access_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 }, row.public);
    return t.access_token;
  } catch (err) {
    // The user revoked access (or the testing-mode token expired): forget the connection.
    if (err instanceof GoogleAuthError && err.code === "invalid_grant") {
      await env.DB.prepare(`DELETE FROM connectors WHERE account_id = ? AND kind = 'google'`).bind(accountId).run();
      return null;
    }
    throw err;
  }
}

// ---------------------------------------------------------------- tools

type Api = <T>(url: string, init?: RequestInit) => Promise<T>;

const utf8b64url = (s: string) => b64url(new TextEncoder().encode(s));
const decodeB64url = (s: string) => new TextDecoder().decode(fromB64url(s));
/** RFC 2047 encoded-word, so non-ASCII subjects survive. */
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(s)))}?=`);
const clean = (s: unknown) => String(s ?? "").replace(/[\r\n]+/g, " ").trim();

function mime(args: Record<string, unknown>): string {
  const headers = [`To: ${clean(args.to)}`, args.cc ? `Cc: ${clean(args.cc)}` : "", `Subject: ${encodeHeader(clean(args.subject))}`, "MIME-Version: 1.0", 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64"].filter(Boolean);
  const body = btoa(String.fromCharCode(...new TextEncoder().encode(String(args.body ?? "")))).replace(/.{76}/g, "$&\r\n");
  return `${headers.join("\r\n")}\r\n\r\n${body}`;
}

type GmailPart = { mimeType?: string; body?: { data?: string }; parts?: GmailPart[]; headers?: { name: string; value: string }[] };

function bodyText(p: GmailPart): string {
  if (p.mimeType === "text/plain" && p.body?.data) return decodeB64url(p.body.data);
  for (const c of p.parts ?? []) {
    const t = bodyText(c);
    if (t) return t;
  }
  if (p.mimeType === "text/html" && p.body?.data) return decodeB64url(p.body.data).replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+\n/g, "\n").replace(/[ \t]+/g, " ");
  return "";
}

const header = (p: GmailPart, name: string) => p.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
const docId = (s: unknown) => String(s ?? "").match(/\/d\/([\w-]+)/)?.[1] ?? String(s ?? "").trim();

function docText(doc: { title?: string; body?: { content?: { paragraph?: { elements?: { textRun?: { content?: string } }[] } }[] } }): string {
  const text = (doc.body?.content ?? []).map((c) => (c.paragraph?.elements ?? []).map((e) => e.textRun?.content ?? "").join("")).join("");
  return `# ${doc.title ?? "Untitled"}\n\n${text.trim()}`;
}

export async function googleTool(env: Env, accountId: string, tool: GoogleToolName, args: Record<string, unknown>): Promise<string> {
  const token = await accessToken(env, accountId);
  if (!token) return notConnected(env);
  const ep = endpoints(env);
  const api: Api = async (url, init) => {
    const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init?.headers ?? {}) } });
    const json = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) throw new Error(`Google API ${res.status}: ${json?.error?.message ?? "request failed"}`);
    return json;
  };

  switch (tool) {
    case "gmail_search": {
      const max = Math.min(25, Math.max(1, Number(args.max_results) || 10));
      const list = await api<{ messages?: { id: string; threadId: string }[] }>(`${ep.gmail}/messages?${new URLSearchParams({ q: String(args.query ?? ""), maxResults: String(max) })}`);
      if (!list.messages?.length) return "No messages match.";
      const rows = await Promise.all(
        list.messages.map(async (m) => {
          const msg = await api<GmailPart & { id: string; threadId: string; snippet?: string; payload: GmailPart }>(`${ep.gmail}/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
          return `- id ${msg.id} · thread ${msg.threadId} · ${header(msg.payload, "Date")} · from ${header(msg.payload, "From")}\n  ${header(msg.payload, "Subject")}: ${msg.snippet ?? ""}`;
        }),
      );
      return rows.join("\n");
    }
    case "gmail_read": {
      const msg = await api<{ id: string; threadId: string; payload: GmailPart }>(`${ep.gmail}/messages/${encodeURIComponent(String(args.id ?? ""))}?format=full`);
      const h = (n: string) => header(msg.payload, n);
      return `From: ${h("From")}\nTo: ${h("To")}\nDate: ${h("Date")}\nSubject: ${h("Subject")}\nThread: ${msg.threadId}\n\n${bodyText(msg.payload).trim().slice(0, 20_000)}`;
    }
    case "gmail_draft":
    case "gmail_send": {
      if (!clean(args.to) || !clean(args.subject)) return "to and subject are required.";
      const message = { raw: utf8b64url(mime(args)), ...(args.thread_id ? { threadId: String(args.thread_id) } : {}) };
      if (tool === "gmail_draft") {
        const d = await api<{ id: string }>(`${ep.gmail}/drafts`, { method: "POST", body: JSON.stringify({ message }) });
        return `Draft created (id ${d.id}). The user can review and send it from Gmail.`;
      }
      const s = await api<{ id: string }>(`${ep.gmail}/messages/send`, { method: "POST", body: JSON.stringify(message) });
      return `Sent (message id ${s.id}) to ${clean(args.to)}.`;
    }
    case "drive_search": {
      const name = String(args.name ?? "").replace(/['\\]/g, "\\$&");
      const q = `trashed = false${name ? ` and name contains '${name}'` : ""}`;
      const r = await api<{ files?: { id: string; name: string; mimeType: string; modifiedTime: string; webViewLink?: string }[] }>(
        `${ep.drive}/files?${new URLSearchParams({ q, pageSize: "25", orderBy: "modifiedTime desc", fields: "files(id,name,mimeType,modifiedTime,webViewLink)" })}`,
      );
      if (!r.files?.length) return "No files found. shipwith only sees Drive files it created or the user opened with it.";
      return r.files.map((f) => `- ${f.name} (${f.mimeType.replace("application/vnd.google-apps.", "google ")}) · modified ${f.modifiedTime} · ${f.webViewLink ?? f.id}`).join("\n");
    }
    case "docs_create": {
      const doc = await api<{ documentId: string }>(`${ep.docs}/documents`, { method: "POST", body: JSON.stringify({ title: clean(args.title) || "Untitled" }) });
      const content = String(args.content ?? "");
      if (content) await api(`${ep.docs}/documents/${doc.documentId}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests: [{ insertText: { location: { index: 1 }, text: content } }] }) });
      return `Created "${clean(args.title)}": https://docs.google.com/document/d/${doc.documentId}/edit`;
    }
    case "docs_read":
      return docText(await api(`${ep.docs}/documents/${encodeURIComponent(docId(args.document))}`)).slice(0, 30_000);
    case "docs_append": {
      const id = docId(args.document);
      await api(`${ep.docs}/documents/${encodeURIComponent(id)}:batchUpdate`, { method: "POST", body: JSON.stringify({ requests: [{ insertText: { endOfSegmentLocation: {}, text: `\n${String(args.text ?? "")}` } }] }) });
      return `Appended to https://docs.google.com/document/d/${id}/edit`;
    }
  }
}
