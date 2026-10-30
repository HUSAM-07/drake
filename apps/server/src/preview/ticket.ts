// Preview credentials (docs/plans/next-phase/04-previews.md §2.2). Both are HMAC-signed and
// stateless, so the preview router needs no storage lookup to route a request:
//   ticket  pv1.<payload>.<sig>   60 s, minted by the app API, redeemed once at /__shipwith/enter
//   cookie  pvc1.<payload>.<sig>  12 h, set by the enter step, bound to one preview hostname
// The payload names the account (which Computer to route to), the Computer's preview key and the
// port. Each kind is signed under its own purpose string, so a ticket never verifies as a cookie.
import { b64url, fromB64url } from "../crypto";

export const TICKET_TTL_MS = 60_000;
export const COOKIE_TTL_MS = 12 * 3600_000;

export interface PreviewGrant {
  /** Account id: the Computer is `COMPUTER.idFromName(accountId)`. */
  accountId: string;
  /** The Computer's preview key (the `c-<key>-<port>` label), checked again by the Computer. */
  key: string;
  port: number;
  /** Expiry, ms since the epoch. */
  exp: number;
}

type Kind = "pv1" | "pvc1";
const PURPOSE: Record<Kind, string> = { pv1: "shipwith-preview-ticket", pvc1: "shipwith-preview-cookie" };

const enc = new TextEncoder();
const dec = new TextDecoder();

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function seal(secret: string, kind: Kind, grant: PreviewGrant): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({ a: grant.accountId, k: grant.key, p: grant.port, e: grant.exp })));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(`${PURPOSE[kind]}\n${kind}.${payload}`));
  return `${kind}.${payload}.${b64url(sig)}`;
}

async function open(secret: string, kind: Kind, token: string | null | undefined, now: number): Promise<PreviewGrant | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== kind) return null;
  try {
    // subtle.verify compares in constant time.
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(parts[2]), enc.encode(`${PURPOSE[kind]}\n${kind}.${parts[1]}`));
    if (!ok) return null;
    const p = JSON.parse(dec.decode(fromB64url(parts[1]))) as { a?: unknown; k?: unknown; p?: unknown; e?: unknown };
    if (typeof p.a !== "string" || typeof p.k !== "string" || typeof p.p !== "number" || typeof p.e !== "number") return null;
    if (p.e <= now) return null;
    return { accountId: p.a, key: p.k, port: p.p, exp: p.e };
  } catch {
    return null;
  }
}

export function mintTicket(secret: string, g: Omit<PreviewGrant, "exp">, now = Date.now()): Promise<string> {
  return seal(secret, "pv1", { ...g, exp: now + TICKET_TTL_MS });
}

export function verifyTicket(secret: string, token: string | null | undefined, now = Date.now()): Promise<PreviewGrant | null> {
  return open(secret, "pv1", token, now);
}

export function mintCookie(secret: string, g: Omit<PreviewGrant, "exp">, now = Date.now()): Promise<string> {
  return seal(secret, "pvc1", { ...g, exp: now + COOKIE_TTL_MS });
}

export function verifyCookie(secret: string, token: string | null | undefined, now = Date.now()): Promise<PreviewGrant | null> {
  return open(secret, "pvc1", token, now);
}

/** Hostname labels are case-insensitive, so the key uses lowercase letters and digits only. */
const KEY_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
export const KEY_LENGTH = 12;

/** A Computer's preview key: random, not derived from the account, so a preview host reveals nothing. */
export function newPreviewKey(): string {
  const bytes = new Uint8Array(KEY_LENGTH);
  crypto.getRandomValues(bytes);
  // 256 % 36 leaves a slight bias; at 12 characters it doesn't matter for an unguessable label.
  return [...bytes].map((b) => KEY_ALPHABET[b % KEY_ALPHABET.length]).join("");
}
