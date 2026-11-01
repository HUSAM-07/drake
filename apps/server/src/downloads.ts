// Stable download links for the Mac app. Releases go to dl.shipwith.si/desktop/ with versioned
// names (shipwith-0.1.0-arm64.dmg), so the site links to /download/mac instead and this sends the
// browser to the newest DMG named in the update feed (latest-mac.yml, the file the app itself
// updates from). Nothing to keep in sync: a release is downloadable the moment its feed is up.

export const DESKTOP_FEED = "https://dl.shipwith.si/desktop";

export type MacArch = "arm64" | "x64";

/** The DMG for an arch in an electron-builder latest-mac.yml (its `files:` urls), or null. */
export function dmgFor(manifest: string, arch: MacArch): string | null {
  for (const [, url] of manifest.matchAll(/^\s*-?\s*url:\s*['"]?([^'"\s]+)['"]?\s*$/gm)) {
    if (url.endsWith(`-${arch}.dmg`)) return url;
  }
  return null;
}

/** GET /download/mac[?arch=x64]: a redirect to the newest DMG (Apple silicon unless asked). */
export async function handleMacDownload(request: Request): Promise<Response> {
  const arch: MacArch = new URL(request.url).searchParams.get("arch") === "x64" ? "x64" : "arm64";
  // The feed is no-cache at the origin; a minute at the edge is plenty for a download link.
  const res = await fetch(`${DESKTOP_FEED}/latest-mac.yml`, { cf: { cacheTtl: 60, cacheEverything: true } }).catch(() => null);
  const file = res?.ok ? dmgFor(await res.text(), arch) : null;
  if (!file) {
    return new Response("The Mac app isn't available to download yet.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "retry-after": "300" } });
  }
  return new Response(null, { status: 302, headers: { location: `${DESKTOP_FEED}/${encodeURIComponent(file)}`, "cache-control": "public, max-age=60" } });
}
