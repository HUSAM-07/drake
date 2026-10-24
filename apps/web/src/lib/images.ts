// Images are resized in the browser before upload: vision models downscale anything past
// ~2k pixels anyway, so sending more only costs bandwidth, storage and tokens.
const MAX_EDGE = 2048;
const MAX_UPLOAD = 10 * 1024 * 1024;
export const ACCEPTED_IMAGES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export interface PreparedImage {
  blob: Blob;
  name: string;
  width: number;
  height: number;
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  if (!ACCEPTED_IMAGES.includes(file.type)) throw new Error(`${file.name}: use a PNG, JPEG, WebP or GIF image`);
  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  // GIFs keep their animation; small images go up untouched.
  if (file.type === "image/gif" || (scale === 1 && file.size <= MAX_UPLOAD)) {
    bitmap.close();
    if (file.size > MAX_UPLOAD) throw new Error(`${file.name} is larger than 10 MB`);
    return { blob: file, name: file.name, width, height };
  }
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  // PNG keeps transparency and crisp screenshots; photos compress far better as JPEG.
  const type = file.type === "image/png" ? "image/png" : "image/jpeg";
  let blob = await canvas.convertToBlob({ type, quality: 0.88 });
  if (blob.size > MAX_UPLOAD) blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  const name = blob.type === file.type ? file.name : file.name.replace(/\.\w+$/, "") + ".jpg";
  return { blob, name, width: w, height: h };
}
