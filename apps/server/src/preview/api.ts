// /api/computer/previews and /api/computer/servers (mounted under the authenticated API in api.ts).
import { Hono, type Context } from "hono";
import type { AppEnv } from "../auth";
import { checkPort, listServers, openPreview, PreviewError, shootPreview } from "./service";

export const previewApi = new Hono<AppEnv>();

async function body(c: Context): Promise<Record<string, unknown>> {
  try {
    return ((await c.req.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const fail = (c: Context, err: unknown) =>
  err instanceof PreviewError ? c.json({ error: err.message }, err.status) : c.json({ error: (err as Error).message ?? "preview failed" }, 502);

/** Ports listening on the computer. Polled by the panel while it's open; never wakes the computer. */
previewApi.get("/servers", async (c) => {
  try {
    return c.json(await listServers(c.env, c.get("account").id));
  } catch (err) {
    return fail(c, err);
  }
});

/** { port, path? } → { origin, host, enterUrl, ticket }. Load enterUrl in the panel's iframe within a minute. */
previewApi.post("/previews", async (c) => {
  const b = await body(c);
  try {
    return c.json(await openPreview(c.env, c.get("account").id, checkPort(b.port), typeof b.path === "string" ? b.path : "/"));
  } catch (err) {
    return fail(c, err);
  }
});

/** { port, path?, width?, height? } → a stored JPEG attachment plus the page's console. */
previewApi.post("/previews/screenshot", async (c) => {
  const b = await body(c);
  try {
    const shot = await shootPreview(c.env, c.get("account").id, {
      port: checkPort(b.port),
      path: typeof b.path === "string" ? b.path : "/",
      width: typeof b.width === "number" ? b.width : undefined,
      height: typeof b.height === "number" ? b.height : undefined,
    });
    return c.json({ attachment: shot.attachment, title: shot.title, label: shot.label, console: shot.console });
  } catch (err) {
    return fail(c, err);
  }
});
