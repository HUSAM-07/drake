// The preview origin: hostname parsing, tickets and cookies, and requests through the router to a
// fake Computer whose fake container serves a port (docs/plans/next-phase/06-testing.md §4).
// Plain web APIs only, so this runs under Node now and in workerd once the pool is set up.
import { describe, expect, it } from "vitest";
import { errorPage, PREVIEW_COOKIE } from "../src/preview/pages";
import { KEY_HEADER, parseListeners, PORT_HEADER, proxyToPort, rewriteLocation, stripCookie, type PortHost } from "../src/preview/proxy";
import { createPreview, ENTER_PATH, handlePreview, isPreviewHost, parsePreviewHost, safeReturnPath } from "../src/preview/router";
import { mintCookie, mintTicket, newPreviewKey, TICKET_TTL_MS, verifyCookie, verifyTicket } from "../src/preview/ticket";

const SECRET = "test-secret-0123456789";
const KEY = "7k3m9qx2pdab";
const ACCOUNT = "acct_1";
const DOMAIN = "preview.shipwith.si";
const HOST = `c-${KEY}-5173.${DOMAIN}`;

// ------------------------------------------------------------- a fake Computer

interface Seen {
  url: string;
  headers: Record<string, string>;
  method: string;
}

/** A container that serves `ports`; records what reached it. */
function fakeContainer(ports: Record<number, (req: Request) => Response | Promise<Response>>, running = true) {
  const seen: Seen[] = [];
  const host: PortHost = {
    running,
    getTcpPort: (port) => ({
      fetch: async (req) => {
        const handler = ports[port];
        if (!handler) throw new Error("connection refused");
        seen.push({ url: req.url, method: req.method, headers: Object.fromEntries(req.headers) });
        return handler(req);
      },
    }),
  };
  return { host, seen };
}

/** The env the router sees: COMPUTER resolves every account to one fake Computer (the DO's preview path, without the DO). */
function fakeEnv(container: ReturnType<typeof fakeContainer>, opts: { key?: string; domain?: string } = {}) {
  const accounts: string[] = [];
  const env = {
    PREVIEW_DOMAIN: opts.domain ?? DOMAIN,
    ENCRYPTION_KEY: SECRET,
    PUBLIC_URL: "https://app.shipwith.si",
    COMPUTER: {
      idFromName: (name: string) => name,
      get: (id: string) => ({
        fetch: async (req: Request) => {
          accounts.push(id);
          const url = new URL(req.url);
          // What Computer.fetch does for a preview request (do/computer.ts).
          if (!isPreviewHost(url.host, env) || !req.headers.get(PORT_HEADER)) return new Response("not found", { status: 404 });
          if (req.headers.get(KEY_HEADER) !== (opts.key ?? KEY)) return errorPage(404, "No such preview", "gone");
          return proxyToPort(container.host, req, Number(req.headers.get(PORT_HEADER)), () => {});
        },
      }),
    },
  };
  return { env: env as any, accounts };
}

const cookieFor = async (port = 5173, key = KEY) => `${PREVIEW_COOKIE}=${await mintCookie(SECRET, { accountId: ACCOUNT, key, port })}`;

// ------------------------------------------------------------- hostnames

describe("parsePreviewHost", () => {
  it("reads the key and port from c-<key>-<port>", () => {
    expect(parsePreviewHost(HOST, DOMAIN)).toEqual({ key: KEY, port: 5173 });
    expect(parsePreviewHost(HOST.toUpperCase(), DOMAIN)).toEqual({ key: KEY, port: 5173 });
  });
  it("accepts the local dev domain with its port", () => {
    expect(parsePreviewHost(`c-${KEY}-3000.preview.localhost:8787`, "preview.localhost:8787")).toEqual({ key: KEY, port: 3000 });
  });
  it("rejects other shapes, ports and domains", () => {
    for (const h of [`c-${KEY}-80.${DOMAIN}`, `c-${KEY}-70000.${DOMAIN}`, `c-short-5173.${DOMAIN}`, `x.c-${KEY}-5173.${DOMAIN}`, `c-${KEY}-5173.evil.si`, DOMAIN, `r-${KEY}-5173.${DOMAIN}`]) {
      expect(parsePreviewHost(h, DOMAIN), h).toBeNull();
    }
  });
  it("only counts hosts under the configured domain, and none when previews are off", () => {
    expect(isPreviewHost(HOST, { PREVIEW_DOMAIN: DOMAIN })).toBe(true);
    expect(isPreviewHost("app.shipwith.si", { PREVIEW_DOMAIN: DOMAIN })).toBe(false);
    expect(isPreviewHost(HOST, { PREVIEW_DOMAIN: "" })).toBe(false);
  });
  it("mints keys that fit the label", () => {
    const k = newPreviewKey();
    expect(parsePreviewHost(`c-${k}-5173.${DOMAIN}`, DOMAIN)?.key).toBe(k);
  });
});

describe("safeReturnPath", () => {
  it("keeps paths on the preview and drops everything else", () => {
    expect(safeReturnPath("/about?x=1")).toBe("/about?x=1");
    for (const to of [null, "", "https://evil.si", "//evil.si", "/\\evil.si", "about"]) expect(safeReturnPath(to)).toBe("/");
  });
});

// ------------------------------------------------------------- tickets and cookies

describe("tickets", () => {
  const grant = { accountId: ACCOUNT, key: KEY, port: 5173 };
  it("round-trips and expires after a minute", async () => {
    const now = 1_700_000_000_000;
    const t = await mintTicket(SECRET, grant, now);
    expect(t.startsWith("pv1.")).toBe(true);
    expect(await verifyTicket(SECRET, t, now + 1000)).toEqual({ ...grant, exp: now + TICKET_TTL_MS });
    expect(await verifyTicket(SECRET, t, now + TICKET_TTL_MS)).toBeNull();
  });
  it("rejects a tampered payload, another secret, and garbage", async () => {
    const t = await mintTicket(SECRET, grant);
    const [kind, payload, sig] = t.split(".");
    const forged = btoa(JSON.stringify({ a: "acct_2", k: KEY, p: 5173, e: Date.now() + 60_000 })).replace(/=+$/, "");
    expect(await verifyTicket(SECRET, `${kind}.${forged}.${sig}`)).toBeNull();
    expect(await verifyTicket("another-secret", t)).toBeNull();
    expect(await verifyTicket(SECRET, `${kind}.${payload}`)).toBeNull();
    expect(await verifyTicket(SECRET, "pv1.%%%.%%%")).toBeNull();
    expect(await verifyTicket(SECRET, null)).toBeNull();
  });
  it("never lets a ticket stand in for a cookie, or the other way round", async () => {
    const ticket = await mintTicket(SECRET, grant);
    const cookie = await mintCookie(SECRET, grant);
    expect(await verifyCookie(SECRET, ticket)).toBeNull();
    expect(await verifyTicket(SECRET, cookie)).toBeNull();
    // Even relabelled, the signature was made for the other purpose.
    expect(await verifyCookie(SECRET, ticket.replace(/^pv1\./, "pvc1."))).toBeNull();
    expect(await verifyCookie(SECRET, cookie)).toMatchObject(grant);
  });
});

// ------------------------------------------------------------- the enter step

describe("/__shipwith/enter", () => {
  const enter = async (env: any, ticket: string, to = "/dashboard", host = HOST) =>
    handlePreview(new Request(`https://${host}${ENTER_PATH}?t=${encodeURIComponent(ticket)}&to=${encodeURIComponent(to)}`), env);

  it("trades a fresh ticket for the preview's cookie and redirects to the page", async () => {
    const { env } = fakeEnv(fakeContainer({}));
    const p = await createPreview(env, { accountId: ACCOUNT, key: KEY, port: 5173 }, "/dashboard");
    expect(p.origin).toBe(`https://${HOST}`);
    const res = await handlePreview(new Request(p.enterUrl), env);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/dashboard");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(new RegExp(`^${PREVIEW_COOKIE}=pvc1\\.`));
    for (const attr of ["Path=/", "HttpOnly", "Secure", "SameSite=None", "Partitioned", "Max-Age=43200"]) expect(cookie).toContain(attr);
    expect(cookie).not.toMatch(/Domain=/i);
  });
  it("uses http, and still a Secure cookie, on the local dev domain", async () => {
    const { env } = fakeEnv(fakeContainer({}), { domain: "preview.localhost:8787" });
    const p = await createPreview(env, { accountId: ACCOUNT, key: KEY, port: 5173 });
    expect(p.enterUrl.startsWith(`http://c-${KEY}-5173.preview.localhost:8787${ENTER_PATH}?t=`)).toBe(true);
    const res = await handlePreview(new Request(p.enterUrl), env);
    expect(res.headers.get("set-cookie")).toContain("Secure");
  });
  it("refuses expired tickets and tickets for another port or key", async () => {
    const { env } = fakeEnv(fakeContainer({}));
    const old = await mintTicket(SECRET, { accountId: ACCOUNT, key: KEY, port: 5173 }, Date.now() - 2 * TICKET_TTL_MS);
    const otherPort = await mintTicket(SECRET, { accountId: ACCOUNT, key: KEY, port: 3000 });
    const otherKey = await mintTicket(SECRET, { accountId: ACCOUNT, key: "aaaaaaaaaaaa", port: 5173 });
    for (const t of [old, otherPort, otherKey, "nonsense"]) {
      const res = await enter(env, t);
      expect(res.status).toBe(401);
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });
  it("never redirects off the preview", async () => {
    const { env } = fakeEnv(fakeContainer({}));
    const t = await mintTicket(SECRET, { accountId: ACCOUNT, key: KEY, port: 5173 });
    expect((await enter(env, t, "//evil.si/x")).headers.get("location")).toBe("/");
  });
});

// ------------------------------------------------------------- proxied requests

describe("requests on the preview origin", () => {
  it("need the preview's cookie", async () => {
    const c = fakeContainer({ 5173: () => new Response("app") });
    const { env } = fakeEnv(c);
    expect((await handlePreview(new Request(`https://${HOST}/`), env)).status).toBe(401);
    // A cookie for another port on the same computer doesn't open this one.
    const other = await handlePreview(new Request(`https://${HOST}/`, { headers: { cookie: await cookieFor(3000) } }), env);
    expect(other.status).toBe(401);
    expect(c.seen).toHaveLength(0);
  });

  it("reach the port with Host rewritten, the cookie stripped, and forwarding headers set", async () => {
    const c = fakeContainer({ 5173: () => new Response("<h1>hi</h1>", { headers: { "content-type": "text/html" } }) });
    const { env, accounts } = fakeEnv(c);
    const res = await handlePreview(
      new Request(`https://${HOST}/src/main.tsx?v=1`, {
        headers: { cookie: `theme=dark; ${await cookieFor()}; sid=abc`, "x-shipwith-account": "acct_spoof", [PORT_HEADER]: "22" },
      }),
      env,
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<h1>hi</h1>");
    expect(accounts).toEqual([ACCOUNT]);
    const [req] = c.seen;
    expect(req.url).toBe("http://localhost:5173/src/main.tsx?v=1");
    expect(new URL(req.url).host).toBe("localhost:5173");
    expect(req.headers["x-forwarded-host"]).toBe(HOST);
    expect(req.headers["x-forwarded-proto"]).toBe("https");
    expect(req.headers.cookie).toBe("theme=dark; sid=abc");
    expect(Object.keys(req.headers).filter((h) => h.startsWith("x-shipwith-"))).toEqual([]);
  });

  it("go to the account named by the cookie, not anything the request says", async () => {
    const c = fakeContainer({ 5173: () => new Response("ok") });
    const { env, accounts } = fakeEnv(c);
    await handlePreview(new Request(`https://${HOST}/`, { headers: { cookie: await cookieFor() } }), env);
    expect(accounts).toEqual([ACCOUNT]);
  });

  it("are refused once the computer's preview key changes", async () => {
    const c = fakeContainer({ 5173: () => new Response("ok") });
    const { env } = fakeEnv(c, { key: "zzzzzzzzzzzz" });
    const res = await handlePreview(new Request(`https://${HOST}/`, { headers: { cookie: await cookieFor() } }), env);
    expect(res.status).toBe(404);
    expect(c.seen).toHaveLength(0);
  });

  it("get the hardening headers, and upstream can't set our cookie", async () => {
    const h = new Headers({ "content-type": "text/html" });
    h.append("set-cookie", `${PREVIEW_COOKIE}=stolen; Path=/`);
    h.append("set-cookie", "app_session=1; Path=/");
    const c = fakeContainer({ 5173: () => new Response("ok", { headers: h }) });
    const { env } = fakeEnv(c);
    const res = await handlePreview(new Request(`https://${HOST}/`, { headers: { cookie: await cookieFor() } }), env);
    expect(res.headers.getSetCookie()).toEqual(["app_session=1; Path=/"]);
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("content-security-policy")).toBe("frame-ancestors https://app.shipwith.si");
  });

  it("pass WebSocket upgrades (HMR) through to the port", async () => {
    const c = fakeContainer({ 5173: () => new Response("upgrade seen", { status: 426 }) });
    const { env } = fakeEnv(c);
    const res = await handlePreview(
      new Request(`https://${HOST}/?token=hmr`, {
        headers: { cookie: await cookieFor(), upgrade: "websocket", connection: "Upgrade", "sec-websocket-protocol": "vite-hmr", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==", "sec-websocket-version": "13" },
      }),
      env,
    );
    expect(res.status).toBe(426);
    const [req] = c.seen;
    expect(req.url).toBe("http://localhost:5173/?token=hmr");
    expect(req.headers.upgrade).toBe("websocket");
    expect(req.headers["sec-websocket-protocol"]).toBe("vite-hmr");
  });

  it("explain a port nobody listens on, and a sleeping computer", async () => {
    const { env } = fakeEnv(fakeContainer({}));
    const res = await handlePreview(new Request(`https://${HOST}/`, { headers: { cookie: await cookieFor() } }), env);
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("Nothing is listening on port 5173 yet");
    const asleep = fakeEnv(fakeContainer({ 5173: () => new Response("ok") }, false));
    const r2 = await handlePreview(new Request(`https://${HOST}/`, { headers: { cookie: await cookieFor() } }), asleep.env);
    expect(r2.status).toBe(503);
  });

  it("keep the server's redirects to itself on the preview", async () => {
    const c = fakeContainer({ 5173: () => new Response(null, { status: 302, headers: { location: "http://localhost:5173/login?next=%2F" } }) });
    const { env } = fakeEnv(c);
    const res = await handlePreview(new Request(`https://${HOST}/`, { headers: { cookie: await cookieFor() } }), env);
    expect(res.headers.get("location")).toBe(`https://${HOST}/login?next=%2F`);
  });

  it("reserve /__shipwith/ for shipwith", async () => {
    const c = fakeContainer({ 5173: () => new Response("ok") });
    const { env } = fakeEnv(c);
    const res = await handlePreview(new Request(`https://${HOST}/__shipwith/other`, { headers: { cookie: await cookieFor() } }), env);
    expect(res.status).toBe(404);
    expect(c.seen).toHaveLength(0);
  });
});

describe("helpers", () => {
  it("rewriteLocation only touches the server's own address", () => {
    const o = `https://${HOST}`;
    expect(rewriteLocation("http://127.0.0.1:5173", 5173, o)).toBe(`${o}/`);
    expect(rewriteLocation("http://localhost:3000/x", 5173, o)).toBe("http://localhost:3000/x");
    expect(rewriteLocation("https://github.com/login", 5173, o)).toBe("https://github.com/login");
    expect(rewriteLocation("/relative", 5173, o)).toBe("/relative");
  });
  it("stripCookie keeps the other cookies", () => {
    expect(stripCookie(`a=1; ${PREVIEW_COOKIE}=x; b=2`, PREVIEW_COOKIE)).toBe("a=1; b=2");
    expect(stripCookie(`${PREVIEW_COOKIE}=x`, PREVIEW_COOKIE)).toBe("");
    expect(stripCookie(null, PREVIEW_COOKIE)).toBe("");
  });
});

// ------------------------------------------------------------- server discovery

describe("parseListeners", () => {
  const out = [
    'LISTEN 0      511          0.0.0.0:5173       0.0.0.0:*    users:(("node",pid=812,fd=23))',
    'LISTEN 0      511             [::]:5173          [::]:*    users:(("node",pid=812,fd=24))',
    'LISTEN 0      511        127.0.0.1:3000       0.0.0.0:*    users:(("next-server",pid=900,fd=20))',
    'LISTEN 0      4096       127.0.0.53%lo:53     0.0.0.0:*    users:(("systemd-resolve",pid=1,fd=13))',
    "LISTEN 0      5                  *:8000             *:*",
    "@@cwd",
    "812 /workspace/site",
    "900 /workspace/next-app",
  ].join("\n");

  it("lists dev-server ports with process, cwd and whether the preview can reach them", () => {
    expect(parseListeners(out)).toEqual([
      { port: 3000, process: "next-server", pid: 900, cwd: "/workspace/next-app", reachable: false },
      { port: 5173, process: "node", pid: 812, cwd: "/workspace/site", reachable: true },
      { port: 8000, process: null, pid: null, cwd: null, reachable: true },
    ]);
  });
  it("copes with no output", () => {
    expect(parseListeners("")).toEqual([]);
  });
});
