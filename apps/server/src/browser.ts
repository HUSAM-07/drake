// Browser tool backed by Cloudflare Browser Run (headless Chromium).
import puppeteer from "@cloudflare/puppeteer";
import type { Attachment, BrowserAction, BrowserResult } from "@shipwith/core";
import { htmlToText } from "@shipwith/core";

/** Screenshots are for the person watching the chat (the model gets the page text). */
const VIEWPORT = { width: 1280, height: 800 };
const MAX_SHOTS = 4;

/** `save` stores a JPEG screenshot and returns it as an attachment the chat can show. */
export async function browse(
  binding: Fetcher,
  url: string,
  actions: BrowserAction[],
  save: (jpeg: Uint8Array, name: string) => Promise<Attachment>,
): Promise<{ output: string; data: BrowserResult }> {
  const browser = await puppeteer.launch(binding as any);
  try {
    const page = await browser.newPage();
    await page.setViewport(VIEWPORT);
    await page.goto(url, { waitUntil: "networkidle0", timeout: 30_000 });
    const notes: string[] = [];
    const shots: Attachment[] = [];
    const shoot = async () => {
      const jpeg = (await page.screenshot({ type: "jpeg", quality: 70 })) as Uint8Array;
      const host = new URL(page.url()).hostname || "page";
      shots.push({ ...(await save(jpeg, `${host}-${shots.length + 1}.jpg`)), width: VIEWPORT.width, height: VIEWPORT.height });
    };
    let shotIsCurrent = false;
    for (const a of actions.slice(0, 20)) {
      shotIsCurrent = false;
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
          if (shots.length < MAX_SHOTS - 1) {
            await shoot();
            shotIsCurrent = true;
            notes.push("screenshot shown to the user");
          }
          break;
      }
    }
    // The final page, unless the last action already captured it.
    if (!shotIsCurrent) await shoot().catch((err) => console.error("browser screenshot failed", err));
    const title = await page.title();
    const text = htmlToText(await page.content());
    return {
      output: `URL: ${page.url()}\nTitle: ${title}\n${notes.length ? `Actions:\n${notes.join("\n")}\n` : ""}\n${text}`,
      data: { kind: "browser", url: page.url(), title, shots },
    };
  } finally {
    await browser.close();
  }
}
