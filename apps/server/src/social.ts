// Sign in with Google / Apple: the OpenID Connect side. Account matching and session tokens
// live in auth.ts; the routes are in api.ts.
//
// CSRF works like the Google connector's: `state` is HMAC-signed and must match a nonce cookie
// on the browser that started the flow. The OIDC `nonce` sent to the provider is sha256 of that
// cookie, so an id_token is only accepted on the browser it was issued for.
//
// Login asks for `openid email profile` (Google) / `name email` (Apple) only. The Gmail / Drive
// scopes stay with the connector (connectors/google.ts), which the user grants separately.
import { b64url, decryptJson, encryptJson, fromB64url, hmacSha256Hex, randomToken, sha256, timingSafeEqual, requireSecret } from "./crypto";
import type { Env } from "./env";
import type { ProviderProfile } from "./auth";

export type Provider = "google" | "apple";
export const LOGIN_COOKIE = "shipwith_login";

const enc = new TextEncoder();
const dec = new TextDecoder();

export const googleLoginAvailable = (env: Env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const appleLoginAvailable = (env: Env) => !!(env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_SERVICES_ID && env.APPLE_PRIVATE_KEY);
export const loginProviders = (env: Env) => ({ google: googleLoginAvailable(env), apple: appleLoginAvailable(env) });

/** Endpoints, overridable with GOOGLE_TEST_BASE / APPLE_TEST_BASE so the e2e suite can use a local fake. */
function endpoints(env: Env) {
  const g = env.GOOGLE_TEST_BASE?.replace(/\/$/, "");
  const a = env.APPLE_TEST_BASE?.replace(/\/$/, "");
  return {
    google: {
      auth: g ? `${g}/auth` : "https://accounts.google.com/o/oauth2/v2/auth",
      token: g ? `${g}/token` : "https://oauth2.googleapis.com/token",
      jwks: g ? `${g}/certs` : "https://www.googleapis.com/oauth2/v3/certs",
      issuers: ["https://accounts.google.com", "accounts.google.com"],
    },
    apple: {
      auth: a ? `${a}/auth/authorize` : "https://appleid.apple.com/auth/authorize",
      token: a ? `${a}/auth/token` : "https://appleid.apple.com/auth/token",
      jwks: a ? `${a}/auth/keys` : "https://appleid.apple.com/auth/keys",
      issuers: ["https://appleid.apple.com"],
    },
  };
}

const redirectUri = (env: Env, p: Provider) => `${env.PUBLIC_URL.replace(/\/$/, "")}/api/auth/${p}/callback`;
const stateKey = (env: Env) => `login-state:${requireSecret(env)}`;

/** Only same-origin paths ("/app/x"), never "//evil.com", "/\evil.com" or absolute URLs. */
export function safeNext(next: unknown): string | null {
  return typeof next === "string" && next.length < 512 && /^\/(?![/\\])[\x21-\x7e]*$/.test(next) ? next : null;
}

export interface LoginState {
  /** Where the browser lands afterwards (already checked by safeNext). */
  next: string | null;
  /** The page that started the flow; errors go back there. */
  from: "/login" | "/signup";
  /** Browser time zone, for a new account's settings and Primary bot. */
  tz: string | null;
  /** The OIDC nonce the provider must echo in its id_token. */
  oidcNonce: string;
  /**
   * Set when a signed-in user is connecting this provider from Settings rather than signing in.
   * `move` is their confirmation that an identity which is another account's only way in may move here.
   */
  link: { accountId: string; move: boolean } | null;
  /**
   * Set when the Mac app started this in the user's browser (Google refuses sign-in inside an app's
   * own window). The result goes back through the app's URL scheme, and its login code only
   * redeems with the verifier behind `challenge`, which never leaves the app (PKCE, RFC 8252).
   */
  app: AppHandoff | null;
}

/** The Mac app's URL schemes: the release build's, and the dev build's. */
export const APP_SCHEMES = ["shipwith", "shipwith-dev"] as const;
export interface AppHandoff {
  scheme: (typeof APP_SCHEMES)[number];
  /** base64url(SHA-256(verifier)), the S256 PKCE challenge. */
  challenge: string;
}

/** A Mac app sign-in's scheme and challenge from the start URL, or null when either is missing or malformed. */
export function appHandoff(scheme: unknown, challenge: unknown): AppHandoff | null {
  if (!APP_SCHEMES.includes(scheme as AppHandoff["scheme"]) || typeof challenge !== "string" || !/^[\w-]{43}$/.test(challenge)) return null;
  return { scheme: scheme as AppHandoff["scheme"], challenge };
}

/** The app's address for a finished sign-in: its window opens /app/auth with this fragment. */
export const appReturn = (app: AppHandoff, fragment: Record<string, string>) => `${app.scheme}://app/auth#${new URLSearchParams(fragment)}`;

// ---------------------------------------------------------------- start

export async function startLogin(env: Env, provider: Provider, opts: { next?: string; from?: string; tz?: string; link?: { accountId: string; move: boolean }; app?: AppHandoff | null }): Promise<{ url: string; cookieNonce: string }> {
  const cookieNonce = randomToken(16);
  const s = {
    p: provider,
    n: cookieNonce,
    e: Date.now() + 10 * 60_000,
    x: safeNext(opts.next),
    f: opts.from === "/signup" ? "/signup" : "/login",
    z: opts.tz && /^[\w+\-/]{1,64}$/.test(opts.tz) ? opts.tz : null,
    l: opts.link?.accountId ?? null,
    m: !!opts.link?.move,
    ...(opts.app ? { a: opts.app.scheme, c: opts.app.challenge } : {}),
  };
  const payload = b64url(enc.encode(JSON.stringify(s)));
  const state = `${payload}.${await hmacSha256Hex(stateKey(env), payload)}`;
  const nonce = await sha256(cookieNonce);
  const ep = endpoints(env)[provider];
  const url = new URL(ep.auth);
  url.search = new URLSearchParams(
    provider === "google"
      ? { client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(env, "google"), response_type: "code", scope: "openid email profile", prompt: "select_account", state, nonce }
      : // Apple posts the result back (form_post), and only then when name/email are requested.
        { client_id: env.APPLE_SERVICES_ID!, redirect_uri: redirectUri(env, "apple"), response_type: "code", response_mode: "form_post", scope: "name email", state, nonce },
  ).toString();
  return { url: url.toString(), cookieNonce };
}

/**
 * Validates state + cookie nonce for the provider. Failures still say where to send the browser
 * (the page that started it, or Settings for a link), read only from a correctly signed state.
 */
export async function readLoginState(env: Env, provider: Provider, state: string | undefined, cookieNonce: string | undefined): Promise<{ ok: true; state: LoginState } | { ok: false; from: LoginState["from"] | "/app/settings"; app: AppHandoff | null }> {
  const [payload, sig] = (state ?? "").split(".");
  let s: { p: Provider; n: string; e: number; x: string | null; f: LoginState["from"]; z: string | null; l?: string | null; m?: boolean; a?: string; c?: string } | null = null;
  if (payload && sig && timingSafeEqual(await hmacSha256Hex(stateKey(env), payload), sig)) {
    try {
      s = JSON.parse(dec.decode(fromB64url(payload)));
    } catch {
      s = null;
    }
  }
  const from = s?.f === "/signup" ? "/signup" : "/login";
  const app = appHandoff(s?.a, s?.c);
  if (!s || s.p !== provider || s.e < Date.now() || !cookieNonce || !timingSafeEqual(s.n, cookieNonce)) return { ok: false, from: s?.l ? "/app/settings" : from, app };
  return { ok: true, state: { next: safeNext(s.x), from, tz: s.z, oidcNonce: await sha256(cookieNonce), link: s.l ? { accountId: s.l, move: !!s.m } : null, app } };
}

// ---------------------------------------------------------------- callbacks, settled once

const CALLBACK_TTL = 10 * 60_000;
const CALLBACK_WAIT = 20_000;

/**
 * Runs a callback's work once per provider code, and gives a repeat the same answer. Browsers do
 * load the callback twice (a retried or repeated navigation), and the provider's code works only
 * once: without this the repeat spends it again, fails (invalid_grant), and its error page replaces
 * the sign-in that just worked. `settle` returns where to send the browser; a repeat that arrives
 * while the first is still working waits for it. Callers check state and the cookie first, so a
 * code on its own never gets an answer.
 */
export async function onceCallback(env: Env, provider: Provider, code: string, settle: () => Promise<string>, fallback: string): Promise<string> {
  const key = await sha256(`${provider}:${code}`);
  const now = Date.now();
  const claim = await env.DB.prepare(`INSERT OR IGNORE INTO oauth_callbacks (key, created_at, expires_at) VALUES (?, ?, ?)`).bind(key, now, now + CALLBACK_TTL).run();
  if (claim.meta.changes) {
    let location = fallback;
    try {
      location = await settle();
    } finally {
      // The location can hold a one-time login code: stored encrypted, kept only as long as a repeat could come.
      await env.DB.prepare(`UPDATE oauth_callbacks SET location = ? WHERE key = ?`).bind(await encryptJson(env.ENCRYPTION_KEY, location), key).run();
    }
    return location;
  }
  for (const until = now + CALLBACK_WAIT; Date.now() < until; await new Promise((r) => setTimeout(r, 250))) {
    const row = await env.DB.prepare(`SELECT location FROM oauth_callbacks WHERE key = ?`).bind(key).first<{ location: string | null }>();
    if (row?.location) return decryptJson<string>(env.ENCRYPTION_KEY, row.location);
  }
  return fallback;
}

// ---------------------------------------------------------------- finish

export class LoginError extends Error {
  constructor(
    public code: "failed" | "unverified_email" | "no_email",
    message: string,
  ) {
    super(message);
  }
}

async function tokenRequest(url: string, params: Record<string, string>): Promise<{ id_token: string }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(params) });
  const json = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !json.id_token) throw new LoginError("failed", `token endpoint ${res.status}: ${json.error ?? "no id_token"}`);
  return json as { id_token: string };
}

const truthy = (v: unknown) => v === true || v === "true";

export async function completeGoogleLogin(env: Env, code: string, oidcNonce: string): Promise<ProviderProfile> {
  const ep = endpoints(env).google;
  const t = await tokenRequest(ep.token, { client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, code, grant_type: "authorization_code", redirect_uri: redirectUri(env, "google") });
  const c = await verifyIdToken(t.id_token, { jwks: ep.jwks, issuers: ep.issuers, audience: env.GOOGLE_CLIENT_ID!, nonce: oidcNonce });
  if (typeof c.email !== "string" || !c.email) throw new LoginError("no_email", "Google returned no email");
  if (!truthy(c.email_verified)) throw new LoginError("unverified_email", "Google email is not verified");
  return { provider: "google", subject: String(c.sub), email: c.email.toLowerCase(), name: typeof c.name === "string" ? c.name : "" };
}

/**
 * Apple's `user` form field ({"name":{"firstName","lastName"},"email"}) is only sent the first
 * time someone authorizes shipwith, so it's the one chance to learn their name.
 */
export async function completeAppleLogin(env: Env, code: string, oidcNonce: string, userField?: string): Promise<ProviderProfile> {
  const ep = endpoints(env).apple;
  const t = await tokenRequest(ep.token, { client_id: env.APPLE_SERVICES_ID!, client_secret: await appleClientSecret(env), code, grant_type: "authorization_code", redirect_uri: redirectUri(env, "apple") });
  const c = await verifyIdToken(t.id_token, { jwks: ep.jwks, issuers: ep.issuers, audience: env.APPLE_SERVICES_ID!, nonce: oidcNonce });
  if (typeof c.email !== "string" || !c.email) throw new LoginError("no_email", "Apple returned no email");
  // Hide My Email relay addresses (…@privaterelay.appleid.com) are verified too: Apple forwards them.
  if (!truthy(c.email_verified)) throw new LoginError("unverified_email", "Apple email is not verified");
  let name = "";
  try {
    const u = userField ? (JSON.parse(userField) as { name?: { firstName?: string; lastName?: string } }) : null;
    name = [u?.name?.firstName, u?.name?.lastName].filter(Boolean).join(" ").trim().slice(0, 100);
  } catch {
    // malformed `user`: carry on without a name
  }
  return { provider: "apple", subject: String(c.sub), email: c.email.toLowerCase(), name, relay: truthy(c.is_private_email) };
}

// ---------------------------------------------------------------- Apple client secret

let cachedSecret: { value: string; exp: number; keyId: string } | null = null;

/**
 * Apple's client_secret is an ES256 JWT we sign with the Sign in with Apple key (.p8, PKCS8).
 * Valid for up to six months; we mint one per isolate per day.
 */
export async function appleClientSecret(env: Env): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedSecret && cachedSecret.keyId === env.APPLE_KEY_ID && cachedSecret.exp - 3600 > now) return cachedSecret.value;
  // Accept the .p8 as pasted (PEM, possibly with literal "\n") or as the bare base64 body.
  const body = env.APPLE_PRIVATE_KEY!.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey("pkcs8", fromB64url(body.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const exp = now + 86400;
  const head = b64url(enc.encode(JSON.stringify({ alg: "ES256", kid: env.APPLE_KEY_ID })));
  const claims = b64url(enc.encode(JSON.stringify({ iss: env.APPLE_TEAM_ID, iat: now, exp, aud: "https://appleid.apple.com", sub: env.APPLE_SERVICES_ID })));
  // WebCrypto's ECDSA output is already the raw r||s form JWS wants.
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${claims}`));
  cachedSecret = { value: `${head}.${claims}.${b64url(sig)}`, exp, keyId: env.APPLE_KEY_ID! };
  return cachedSecret.value;
}

// ---------------------------------------------------------------- id_token verification

type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string };
const jwksCache = new Map<string, { at: number; keys: Jwk[] }>();

async function signingKey(url: string, kid: string): Promise<Jwk | undefined> {
  const hit = jwksCache.get(url);
  const fresh = hit && Date.now() - hit.at < 3600_000 ? hit.keys.find((k) => k.kid === kid) : undefined;
  if (fresh) return fresh;
  // Unknown kid: the provider may have rotated keys, so refetch.
  const res = await fetch(url);
  if (!res.ok) throw new LoginError("failed", `jwks ${res.status}`);
  const keys = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  jwksCache.set(url, { at: Date.now(), keys });
  return keys.find((k) => k.kid === kid);
}

/** Checks an RS256 id_token's signature against the provider's JWKS, then iss / aud / exp / nonce. */
export async function verifyIdToken(token: string, o: { jwks: string; issuers: string[]; audience: string; nonce: string }): Promise<Record<string, unknown>> {
  const fail = (why: string): never => {
    throw new LoginError("failed", `id_token rejected: ${why}`);
  };
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) fail("malformed");
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(dec.decode(fromB64url(h)));
    claims = JSON.parse(dec.decode(fromB64url(p)));
  } catch {
    return fail("malformed");
  }
  if (header.alg !== "RS256" || !header.kid) fail(`alg ${header.alg}`);
  const jwk = await signingKey(o.jwks, header.kid!);
  if (!jwk) fail("unknown signing key");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk!.kty, n: jwk!.n, e: jwk!.e }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromB64url(s), enc.encode(`${h}.${p}`)))) fail("bad signature");
  const aud = claims.aud;
  if (!o.issuers.includes(String(claims.iss))) fail("issuer");
  if (!(aud === o.audience || (Array.isArray(aud) && aud.includes(o.audience)))) fail("audience");
  if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now() - 60_000) fail("expired");
  if (typeof claims.nonce !== "string" || !timingSafeEqual(claims.nonce, o.nonce)) fail("nonce");
  if (!claims.sub) fail("no subject");
  return claims;
}
