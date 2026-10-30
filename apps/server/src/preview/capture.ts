// Screenshots and console output of a preview, taken by Browser Rendering. The panel's iframe is
// cross-origin to the app, so the browser can't capture it; the server opens the preview in a
// headless browser at the panel's width instead, holding a cookie minted for that one preview.
import puppeteer from "@cloudflare/puppeteer";
import { htmlToText } from "@shipwith/core";

export interface ConsoleEntry {
  type: string;
  text: string;
}

export interface Capture {
  jpeg: Uint8Array | null;
  width: number;
  height: number;
  title: string;
  /** Where the page ended up, without the ticket. */
  url: string;
  text: string;
  console: ConsoleEntry[];
}

const MAX_CONSOLE = 50;

/** The preview's cookie, given to the headless browser up front so it never needs the enter redirect. */
export interface CaptureCookie {
  name: string;
  value: string;
}

export async function capture(binding: Fetcher, url: string, opts: { width?: number; height?: number; screenshot?: boolean; cookie?: CaptureCookie } = {}): Promise<Capture> {
  const width = Math.min(Math.max(Math.round(opts.width ?? 1280), 320), 1920);
  const height = Math.min(Math.max(Math.round(opts.height ?? 800), 320), 1600);
  const browser = await puppeteer.launch(binding as any);
  try {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    const entries: ConsoleEntry[] = [];
    const log = (e: ConsoleEntry) => entries.length < MAX_CONSOLE && entries.push({ type: e.type, text: e.text.slice(0, 2000) });
    page.on("console", (m: any) => log({ type: m.type(), text: m.text() }));
    page.on("pageerror", (err: any) => log({ type: "pageerror", text: String(err?.message ?? err) }));
    page.on("requestfailed", (r: any) => log({ type: "requestfailed", text: `${r.method()} ${r.url()}: ${r.failure()?.errorText ?? "failed"}` }));
    if (opts.cookie) {
      // Host-only (no domain), like the __Host- cookie the enter step sets.
      await page.setCookie({ name: opts.cookie.name, value: opts.cookie.value, url: new URL("/", url).href, path: "/", httpOnly: true, secure: true, sameSite: "None" });
    }
    // Dev servers keep an HMR socket open, so "idle" may never come; take what loaded by then.
    await page.goto(url, { waitUntil: "networkidle2", timeout: 20_000 }).catch((err: Error) => log({ type: "timeout", text: err.message }));
    const jpeg = opts.screenshot === false ? null : ((await page.screenshot({ type: "jpeg", quality: 75 })) as Uint8Array);
    return {
      jpeg,
      width,
      height,
      title: await page.title(),
      url: page.url(),
      text: htmlToText(await page.content()).slice(0, 6000),
      console: entries,
    };
  } finally {
    await browser.close();
  }
}

/** The console as the agent reads it: errors first, one line each. */
export function formatConsole(entries: ConsoleEntry[]): string {
  if (!entries.length) return "No console messages or page errors.";
  const rank = (t: string) => (t === "error" || t === "pageerror" ? 0 : t === "warning" || t === "requestfailed" ? 1 : 2);
  return [...entries]
    .sort((a, b) => rank(a.type) - rank(b.type))
    .map((e) => `[${e.type}] ${e.text}`)
    .join("\n");
}
