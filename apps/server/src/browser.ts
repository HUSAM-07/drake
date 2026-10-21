// Browser tool backed by Cloudflare Browser Rendering (headless Chromium).
import puppeteer from "@cloudflare/puppeteer";
import type { BrowserAction } from "@shipwith/core";
import { htmlToText } from "@shipwith/core";

export async function browse(binding: Fetcher, url: string, actions: BrowserAction[]): Promise<string> {
  const browser = await puppeteer.launch(binding as any);
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "networkidle0", timeout: 30_000 });
    const notes: string[] = [];
    for (const a of actions.slice(0, 20)) {
      switch (a.type) {
        case "click":
          await page.click(a.selector);
          notes.push(`clicked ${a.selector}`);
          break;
        case "type":
          await page.type(a.selector, a.text);
          notes.push(`typed into ${a.selector}`);
          break;
        case "wait":
          await new Promise((r) => setTimeout(r, Math.min(a.ms, 10_000)));
          break;
        case "extract": {
          const html = a.selector ? await page.$eval(a.selector, (el: any) => el.outerHTML) : await page.content();
          notes.push(`extract ${a.selector ?? "page"}:\n${htmlToText(String(html)).slice(0, 6000)}`);
          break;
        }
        case "screenshot":
          notes.push("(screenshot captured; image output is not returned to the model in this version)");
          break;
      }
    }
    const title = await page.title();
    const text = htmlToText(await page.content());
    return `URL: ${page.url()}\nTitle: ${title}\n${notes.length ? `Actions:\n${notes.join("\n")}\n` : ""}\n${text}`;
  } finally {
    await browser.close();
  }
}
