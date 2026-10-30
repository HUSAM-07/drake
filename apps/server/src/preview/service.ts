// What the app API and the agents' preview tools share: opening a preview, listing servers,
// screenshots and console output. Each goes through the account's Computer.
import type { Attachment, BrowserResult } from "@shipwith/core";
import type { Env } from "../env";
import { storeImage } from "../files";
import { capture, formatConsole, type ConsoleEntry } from "./capture";
import { validPort, type Listener } from "./proxy";
import { createPreview, previewCookie, previewDomain, previewOrigin, safeReturnPath } from "./router";

const computer = (env: Env, accountId: string) => env.COMPUTER.get(env.COMPUTER.idFromName(accountId));

export class PreviewError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 501 = 400,
  ) {
    super(message);
  }
}

export function checkPort(port: unknown): number {
  const n = Number(port);
  if (!validPort(n)) throw new PreviewError("port must be a number from 1024 to 65535");
  return n;
}

/** A fresh preview link: `enterUrl` works for a minute and leaves the browser with the preview's cookie. */
export async function openPreview(env: Env, accountId: string, port: number, path = "/") {
  if (!previewDomain(env)) throw new PreviewError("Previews aren't set up on this server yet.", 501);
  const key = await computer(env, accountId).previewKey();
  return { port, path: safeReturnPath(path), ...(await createPreview(env, { accountId, key, port }, path)) };
}

export function listServers(env: Env, accountId: string): Promise<{ state: "running" | "sleeping" | "unavailable"; servers: Listener[] }> {
  return computer(env, accountId).servers();
}

export interface Shot {
  attachment: Attachment | null;
  title: string;
  /** localhost:5173/path: how the panel and the agents name the page. */
  label: string;
  console: ConsoleEntry[];
  text: string;
}

/** Opens the preview in Browser Rendering at `width`×`height`, holding the preview's own cookie. */
export async function shootPreview(env: Env, accountId: string, opts: { port: number; path?: string; width?: number; height?: number; screenshot?: boolean }): Promise<Shot> {
  if (!env.BROWSER) throw new PreviewError("Screenshots need Browser Rendering, which isn't configured on this server.", 501);
  const domain = previewDomain(env);
  if (!domain) throw new PreviewError("Previews aren't set up on this server yet.", 501);
  const grant = { accountId, key: await computer(env, accountId).previewKey(), port: opts.port };
  const c = await capture(env.BROWSER, `${previewOrigin(domain, grant)}${safeReturnPath(opts.path ?? "/")}`, { ...opts, cookie: await previewCookie(env, grant) });
  const at = new URL(c.url);
  const label = `localhost:${opts.port}${at.pathname === "/" && !at.search ? "" : `${at.pathname}${at.search}`}`;
  const attachment = c.jpeg
    ? await storeImage(env, accountId, c.jpeg, { mime: "image/jpeg", name: `preview-${opts.port}-${c.width}w.jpg`, width: c.width, height: c.height })
    : null;
  return { attachment, title: c.title, label, console: c.console, text: c.text };
}

// ------------------------------------------------------------- agent tools

/** `http://localhost:5173/x` (or 127.0.0.1, 0.0.0.0) → { port: 5173, path: "/x" }. */
export function localTarget(url: string): { port: number; path: string } | null {
  const m = /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::(\d+))?(\/[^#]*)?/i.exec(url.trim());
  if (!m) return null;
  return { port: Number(m[1] ?? 80), path: m[2] ?? "/" };
}

const BIND_HINT = "Bind the server to 0.0.0.0 (Vite: --host 0.0.0.0; Next: -H 0.0.0.0; python3 -m http.server already does).";

/** The preview functions the harness's preview_* tools call (core/src/harness/tools.ts). */
export function agentPreviewTools(env: Env, accountId: string) {
  const status = async (port: number): Promise<string | null> => {
    const { state, servers } = await listServers(env, accountId);
    if (state === "sleeping") return "The computer is asleep, so nothing is running. Start the dev server first (shell), then try again.";
    if (state === "unavailable") return "Previews need the cloud computer, which isn't available on this server.";
    const s = servers.find((x) => x.port === port);
    if (!s) {
      const others = servers.filter((x) => x.reachable).map((x) => x.port);
      return `Nothing is listening on port ${port}.${others.length ? ` Listening: ${others.join(", ")}.` : ""} Start the dev server in the background (e.g. nohup pnpm dev --host 0.0.0.0 > /tmp/dev.log 2>&1 &). ${BIND_HINT}`;
    }
    if (!s.reachable) return `${s.process ?? "A server"} on port ${port} listens on 127.0.0.1 only, so the preview can't reach it. ${BIND_HINT}`;
    return null;
  };
  return {
    async url(port: number, path = "/"): Promise<string> {
      const problem = await status(checkPort(port));
      const p = await openPreview(env, accountId, port, path);
      return [
        problem ?? `Port ${port} is listening.`,
        `Preview: ${p.origin}${p.path}`,
        "The user opens it from the Preview panel (Computer → Preview, or the Preview tab beside the chat); the address alone only works from shipwith. Refer to it as localhost:" + port + ".",
      ].join("\n");
    },
    async screenshot(target: { port?: number; url?: string; path?: string; width?: number }): Promise<{ output: string; data?: BrowserResult }> {
      const local = target.url ? localTarget(target.url) : null;
      const port = checkPort(target.port ?? local?.port);
      const problem = await status(port);
      if (problem) return { output: problem };
      const shot = await shootPreview(env, accountId, { port, path: target.path ?? local?.path, width: target.width });
      const errors = shot.console.filter((e) => e.type === "error" || e.type === "pageerror");
      return {
        output: [
          `Screenshot of ${shot.label} at ${target.width ?? 1280}px wide, shown to the user.`,
          `Title: ${shot.title || "(none)"}`,
          errors.length ? `Console errors (${errors.length}):\n${formatConsole(errors)}` : "No console errors.",
          `Page text:\n${shot.text}`,
        ].join("\n"),
        data: { kind: "browser", url: shot.label, title: shot.title, shots: shot.attachment ? [shot.attachment] : [] },
      };
    },
    async console(port: number, path = "/"): Promise<string> {
      checkPort(port);
      const problem = await status(port);
      if (problem) return problem;
      const shot = await shootPreview(env, accountId, { port, path, screenshot: false });
      return `Console of ${shot.label} after it loaded:\n${formatConsole(shot.console)}`;
    },
  };
}
