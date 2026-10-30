// The preview origin (docs/plans/next-phase/04-previews.md §2): `c-<key>-<port>.<PREVIEW_DOMAIN>`
// reaches port <port> of the cloud Computer whose preview key is <key>. Previews run code an agent
// wrote, so they live on their own origin and never see the app's credentials; access is a signed
// per-preview cookie that only the app can hand out (via a 60 s ticket).
//
// PREVIEW_DOMAIN is preview.shipwith.si in production (needs the wildcard DNS record and route,
// open question O3) and preview.localhost:8787 under `wrangler dev`.
import type { Env } from "../env";
import { requireSecret } from "../crypto";
import { errorPage, PREVIEW_COOKIE } from "./pages";
import { KEY_HEADER, PORT_HEADER, validPort } from "./proxy";
import { COOKIE_TTL_MS, KEY_LENGTH, mintCookie, mintTicket, verifyCookie, verifyTicket } from "./ticket";

export const ENTER_PATH = "/__shipwith/enter";

type PreviewEnv = Pick<Env, "PREVIEW_DOMAIN" | "ENCRYPTION_KEY" | "PUBLIC_URL" | "COMPUTER">;

export interface PreviewLabel {
  key: string;
  port: number;
}

const LABEL = new RegExp(`^c-([a-z0-9]{${KEY_LENGTH}})-(\\d{1,5})$`);

/** The preview domain this server answers for (host and optional port), or null when previews are off. */
export function previewDomain(env: Pick<Env, "PREVIEW_DOMAIN">): string | null {
  return env.PREVIEW_DOMAIN?.trim().toLowerCase() || null;
}

/** Whether `host` (a URL's host, with its port) is on the preview domain. */
export function isPreviewHost(host: string, env: Pick<Env, "PREVIEW_DOMAIN">): boolean {
  const domain = previewDomain(env);
  return !!domain && host.toLowerCase().endsWith(`.${domain}`);
}

/** `c-7k3m9qx2pdab-5173.preview.shipwith.si` → { key, port }; anything else, null. */
export function parsePreviewHost(host: string, domain: string): PreviewLabel | null {
  const h = host.toLowerCase();
  if (!h.endsWith(`.${domain}`)) return null;
  const m = LABEL.exec(h.slice(0, -domain.length - 1));
  if (!m) return null;
  const port = Number(m[2]);
  return validPort(port) ? { key: m[1], port } : null;
}

/** Local preview domains (*.localhost) are plain http; everything else is https. */
function isLocal(domain: string): boolean {
  return /(^|\.)localhost(:\d+)?$/.test(domain);
}

export function previewOrigin(domain: string, label: PreviewLabel): string {
  return `${isLocal(domain) ? "http" : "https"}://c-${label.key}-${label.port}.${domain}`;
}

/** `to` must be a path on the preview itself: no scheme, no host, no protocol-relative `//`. */
export function safeReturnPath(to: string | null): string {
  if (!to || !to.startsWith("/") || to.startsWith("//") || to.startsWith("/\\")) return "/";
  return to;
}

/** What the app API hands the panel: the URL to load (it redeems the ticket and sets the cookie). */
export async function createPreview(env: PreviewEnv, grant: { accountId: string; key: string; port: number }, path = "/", now = Date.now()) {
  const domain = previewDomain(env);
  if (!domain) throw new Error("Previews aren't set up on this server (PREVIEW_DOMAIN is empty).");
  const origin = previewOrigin(domain, grant);
  const ticket = await mintTicket(requireSecret(env), grant, now);
  return {
    origin,
    host: new URL(origin).host,
    ticket,
    enterUrl: `${origin}${ENTER_PATH}?t=${encodeURIComponent(ticket)}&to=${encodeURIComponent(safeReturnPath(path))}`,
  };
}

/** The preview's session cookie, for a browser the server drives itself (screenshots). */
export async function previewCookie(env: PreviewEnv, grant: { accountId: string; key: string; port: number }) {
  return { name: PREVIEW_COOKIE, value: await mintCookie(requireSecret(env), grant) };
}

function readCookie(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** Only the app may frame a preview (the panel's iframe); in local dev that's any localhost port. */
function frameAncestors(env: PreviewEnv, domain: string): string {
  const app = new URL(env.PUBLIC_URL).origin;
  return `frame-ancestors ${app}${isLocal(domain) ? " http://localhost:*" : ""}`;
}

/** Hardening on every proxied response: keep upstream away from our cookie, keep previews out of search. */
export function harden(res: Response, env: PreviewEnv, domain: string): Response {
  if (res.status === 101) return res;
  const out = new Response(res.body, res);
  const cookies = out.headers.getSetCookie();
  if (cookies.some((c) => c.trim().startsWith(`${PREVIEW_COOKIE}=`))) {
    out.headers.delete("set-cookie");
    for (const c of cookies) if (!c.trim().startsWith(`${PREVIEW_COOKIE}=`)) out.headers.append("set-cookie", c);
  }
  out.headers.set("x-robots-tag", "noindex, nofollow");
  // A second policy only adds restrictions, so this leaves the app's own CSP in force.
  out.headers.append("content-security-policy", frameAncestors(env, domain));
  return out;
}

/** Entry point from index.ts for any request on the preview domain. */
export async function handlePreview(request: Request, env: PreviewEnv): Promise<Response> {
  const domain = previewDomain(env)!;
  const url = new URL(request.url);
  const label = parsePreviewHost(url.host, domain);
  if (!label) return errorPage(404, "No such preview", "This preview address isn't valid.");
  const secret = requireSecret(env);
  const appLink = { href: `${new URL(env.PUBLIC_URL).origin}/app/computer`, label: "Open shipwith" };

  if (url.pathname === ENTER_PATH) {
    if (request.method !== "GET") return errorPage(405, "Method not allowed", "Open the preview from shipwith.");
    const grant = await verifyTicket(secret, url.searchParams.get("t"));
    if (!grant || grant.key !== label.key || grant.port !== label.port) {
      return errorPage(401, "This preview link has expired", "Preview links work for a minute. Open the preview again from shipwith.", appLink);
    }
    const cookie = await mintCookie(secret, { accountId: grant.accountId, key: grant.key, port: grant.port });
    const secure = url.protocol === "https:" || isLocal(domain);
    return new Response(null, {
      status: 302,
      headers: {
        location: safeReturnPath(url.searchParams.get("to")),
        // SameSite=None so it's sent inside the app's iframe; Partitioned (CHIPS) keys it to the app as the top-level site.
        "set-cookie": `${PREVIEW_COOKIE}=${cookie}; Path=/; Max-Age=${COOKIE_TTL_MS / 1000}; HttpOnly; ${secure ? "Secure; " : ""}SameSite=None; Partitioned`,
        "cache-control": "no-store",
        // The ticket is in this URL; don't pass it on.
        "referrer-policy": "no-referrer",
      },
    });
  }
  if (url.pathname.startsWith("/__shipwith/")) return errorPage(404, "Not found", "That address is reserved for shipwith.");

  const grant = await verifyCookie(secret, readCookie(request.headers.get("cookie"), PREVIEW_COOKIE));
  if (!grant || grant.key !== label.key || grant.port !== label.port) {
    return errorPage(401, "Open this preview from shipwith", "Previews are private to your account. Open it from the Preview panel in shipwith.", appLink);
  }
  const forward = new Request(request);
  forward.headers.set(PORT_HEADER, String(label.port));
  forward.headers.set(KEY_HEADER, label.key);
  const res = await env.COMPUTER.get(env.COMPUTER.idFromName(grant.accountId)).fetch(forward);
  return harden(res, env, domain);
}
