// The Computer's side of a preview: forward one request to a port inside the container, and find
// the ports something is listening on. Kept free of Durable Object state so tests can drive it
// with a fake container (test/preview-router.test.ts).
import { errorPage, PREVIEW_COOKIE } from "./pages";

/** Router → Computer: which port, and the preview key the router checked the cookie against. */
export const PORT_HEADER = "x-shipwith-preview-port";
export const KEY_HEADER = "x-shipwith-preview-key";

export const MIN_PORT = 1024;
export const MAX_PORT = 65535;

export function validPort(port: number): boolean {
  return Number.isInteger(port) && port >= MIN_PORT && port <= MAX_PORT;
}

/** What `ctx.container` offers that a preview needs (a fake in tests, a host shim in local dev). */
export interface PortHost {
  readonly running: boolean;
  getTcpPort(port: number): { fetch(request: Request): Promise<Response> };
}

/**
 * Forward `request` to `port`. `Host` becomes `localhost:<port>` so dev servers that check it
 * (Vite's server.allowedHosts, Next) accept the request; X-Forwarded-Host/Proto carry the preview
 * origin. Never starts a sleeping computer: its dev servers stopped when it went to sleep.
 */
export async function proxyToPort(host: PortHost, request: Request, port: number, onActivity: () => void): Promise<Response> {
  if (!host.running) {
    return errorPage(503, "The computer is asleep", "Its dev servers stopped when it went to sleep. Ask an agent to start the server again, then reload.");
  }
  onActivity();
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith("x-shipwith-")) headers.delete(name);
  const cookie = stripCookie(headers.get("cookie"), PREVIEW_COOKIE);
  if (cookie) headers.set("cookie", cookie);
  else headers.delete("cookie");
  headers.delete("host");
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", url.protocol.replace(":", ""));
  const upstream = new Request(`http://localhost:${port}${url.pathname}${url.search}`, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? null : request.body,
    redirect: "manual",
    // Node (tests) needs this to stream a request body; workerd ignores it.
    duplex: "half",
  } as RequestInit);
  let res: Response;
  try {
    res = await host.getTcpPort(port).fetch(upstream);
  } catch {
    return errorPage(502, `Nothing is listening on port ${port} yet`, "Start the dev server on the computer, bound to 0.0.0.0 (for Vite: vite --host 0.0.0.0), then reload.");
  }
  if (res.status === 101 && res.webSocket) return bridge(res, onActivity);
  // A redirect to the server's own address (http://localhost:5173/login) stays on the preview.
  const location = res.headers.get("location");
  if (location) {
    const rewritten = rewriteLocation(location, port, url.origin);
    if (rewritten !== location) {
      const out = new Response(res.body, res);
      out.headers.set("location", rewritten);
      return out;
    }
  }
  return res;
}

export function rewriteLocation(location: string, port: number, origin: string): string {
  const m = /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::(\d+))?(\/.*)?$/i.exec(location);
  if (!m || Number(m[1] ?? 80) !== port) return location;
  return `${origin}${m[2] ?? "/"}`;
}

/** Drops one cookie from a Cookie header, keeping the rest. */
export function stripCookie(header: string | null, name: string): string {
  if (!header) return "";
  return header
    .split(";")
    .map((c) => c.trim())
    .filter((c) => c && !c.startsWith(`${name}=`))
    .join("; ");
}

/**
 * Accepts both ends of the upgrade so frames pass through this Durable Object. A WebSocket handed
 * straight back doesn't count as activity, and an open HMR socket should keep the computer awake
 * while it's in use.
 */
function bridge(upstream: Response, onActivity: () => void): Response {
  const remote = upstream.webSocket!;
  remote.accept();
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  const pipe = (from: WebSocket, to: WebSocket) => {
    from.addEventListener("message", (e) => {
      onActivity();
      try {
        to.send(e.data);
      } catch {
        // the other side already closed
      }
    });
    from.addEventListener("close", (e) => closeQuietly(to, e.code, e.reason));
    from.addEventListener("error", () => closeQuietly(to, 1011, "upstream error"));
  };
  pipe(server, remote);
  pipe(remote, server);
  const headers = new Headers();
  // Vite's client asks for the "vite-hmr" subprotocol; the browser drops a socket whose answer omits it.
  const protocol = upstream.headers.get("sec-websocket-protocol");
  if (protocol) headers.set("sec-websocket-protocol", protocol);
  return new Response(null, { status: 101, webSocket: client, headers });
}

function closeQuietly(ws: WebSocket, code: number, reason: string): void {
  // Only 1000 and 3000-4999 may be sent; 1005/1006 describe a close, they can't be sent.
  const sendable = code === 1000 || (code >= 3000 && code <= 4999) ? code : 1000;
  try {
    ws.close(sendable, reason);
  } catch {
    // already closed
  }
}

// ------------------------------------------------------------- server discovery

export interface Listener {
  port: number;
  /** The process name `ss` reports (node, python3…), or null when it can't tell. */
  process: string | null;
  pid: number | null;
  cwd: string | null;
  /** Bound to every interface. A loopback-only server can't be previewed: the container reaches ports over its network interface. */
  reachable: boolean;
}

/** Lists TCP listeners with their processes, then each listener's working directory. */
export const LISTENERS_COMMAND = [
  "ss -ltnpH 2>/dev/null",
  "echo '@@cwd'",
  "for p in $(ss -ltnpH 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do echo \"$p $(readlink /proc/$p/cwd 2>/dev/null)\"; done",
].join("; ");

const LOOPBACK = /^(127\.\d+\.\d+\.\d+|\[::1\]|::1|localhost)$/;

/**
 * Parses LISTENERS_COMMAND's output. A line of `ss -ltnpH` looks like
 * `LISTEN 0 511 0.0.0.0:5173 0.0.0.0:* users:(("node",pid=812,fd=23))`.
 * Ports below 1024 are left out (nothing a dev server uses, and never previewable).
 */
export function parseListeners(output: string): Listener[] {
  const [ssPart, cwdPart = ""] = output.split("@@cwd");
  const cwds = new Map<number, string>();
  for (const line of cwdPart.split("\n")) {
    const m = /^(\d+) (\/.*)$/.exec(line.trim());
    if (m) cwds.set(Number(m[1]), m[2]);
  }
  const byPort = new Map<number, Listener>();
  for (const line of ssPart.split("\n")) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 4 || cols[0] !== "LISTEN") continue;
    const local = cols[3];
    const sep = local.lastIndexOf(":");
    const address = local.slice(0, sep).replace(/%.*$/, "");
    const port = Number(local.slice(sep + 1));
    if (!validPort(port)) continue;
    const users = /users:\(\("([^"]*)",pid=(\d+)/.exec(line);
    const pid = users ? Number(users[2]) : null;
    const reachable = !LOOPBACK.test(address);
    const prev = byPort.get(port);
    // One server often listens on IPv4 and IPv6; reachable if either address is.
    byPort.set(port, {
      port,
      process: prev?.process ?? users?.[1] ?? null,
      pid: prev?.pid ?? pid,
      cwd: prev?.cwd ?? (pid != null ? (cwds.get(pid) ?? null) : null),
      reachable: (prev?.reachable ?? false) || reachable,
    });
  }
  return [...byPort.values()].sort((a, b) => a.port - b.port);
}
