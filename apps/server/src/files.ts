// Uploaded files live in R2 under uploads/<id>: images (img_…) and any other file (fil_…). Each
// gets a signed, unguessable URL (/f/<id>/<sig>) so the model provider can fetch an image for
// vision, the bot's computer can download any of them to process it, and <img> tags can show
// images without auth headers. The signature never expires, so the URL is stable and prompt
// caching keeps working. Files that aren't images are only ever served as downloads.
import { id as newId, type Attachment } from "@shipwith/core";
import { hmacSha256Hex, requireSecret, timingSafeEqual } from "./crypto";
import type { Env } from "./env";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Files that aren't images (documents, sheets, code, video). */
export const MAX_FILE_UPLOAD_BYTES = 25 * 1024 * 1024;
/** Upload ids: an image or another file. */
export const UPLOAD_ID = /^(img|fil)_[a-z0-9]+$/;
/** The largest computer file the app previews (it is buffered in the Worker). */
export const MAX_PREVIEW_BYTES = 20 * 1024 * 1024;
export const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

const signingKey = (env: Env) => `files:${requireSecret(env)}`;
const sign = async (env: Env, id: string) => (await hmacSha256Hex(signingKey(env), id)).slice(0, 32);

export async function fileUrl(env: Env, id: string): Promise<string> {
  return `${env.PUBLIC_URL.replace(/\/$/, "")}/f/${id}/${await sign(env, id)}`;
}

export async function verifyFileSig(env: Env, id: string, sig: string): Promise<boolean> {
  return timingSafeEqual(await sign(env, id), sig);
}

/** Store an image for an account (an upload, or a browser screenshot) and describe it as an attachment. */
export async function storeImage(
  env: Env,
  accountId: string,
  body: ArrayBuffer | Uint8Array,
  meta: { mime: string; name: string; width?: number; height?: number },
): Promise<Attachment> {
  return storeUpload(env, accountId, body, meta, "image");
}

/** Store any file for an account; images are the ones IMAGE_TYPES lists. */
export async function storeUpload(
  env: Env,
  accountId: string,
  body: ArrayBuffer | Uint8Array,
  meta: { mime: string; name: string; width?: number; height?: number },
  kind: Attachment["kind"] = IMAGE_TYPES.has(meta.mime) ? "image" : "file",
): Promise<Attachment> {
  const id = newId(kind === "image" ? "img" : "fil");
  await env.FILES.put(`uploads/${id}`, body, {
    httpMetadata: { contentType: meta.mime },
    customMetadata: { accountId, name: meta.name, width: String(meta.width ?? ""), height: String(meta.height ?? "") },
  });
  return { id, kind, name: meta.name, mime: meta.mime, size: body.byteLength, url: await fileUrl(env, id), width: meta.width, height: meta.height };
}

/** Re-read attachments by id, keeping only ones this account uploaded (the client's copy isn't trusted). */
export async function loadAttachments(env: Env, accountId: string, ids: unknown): Promise<Attachment[] | null> {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  if (ids.length > 8) return null;
  const out: Attachment[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || !UPLOAD_ID.test(id)) return null;
    const obj = await env.FILES.head(`uploads/${id}`);
    if (!obj || obj.customMetadata?.accountId !== accountId) return null;
    const m = obj.customMetadata;
    out.push({
      id,
      kind: id.startsWith("img_") ? "image" : "file",
      name: m.name || id,
      mime: obj.httpMetadata?.contentType ?? "application/octet-stream",
      size: obj.size,
      url: await fileUrl(env, id),
      width: Number(m.width) || undefined,
      height: Number(m.height) || undefined,
    });
  }
  return out;
}
