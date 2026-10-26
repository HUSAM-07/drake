// shipwith service worker. The build (vite.config.ts, `serviceWorker`) fills in VERSION and
// PRECACHE and emits this file as /sw.js.
//
// - Hashed build assets (/assets/*) never change, so they're served cache-first.
// - Pages are network-first: you always get the latest deploy, but if the network is down or
//   slow the cached app shell opens anyway, so the installed app starts offline.
// - The API, webhooks, realtime socket and file links are never touched.
const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE = `shipwith-${VERSION}`;
// Cached as "/": the server redirects /index.html there, and a redirected response can't answer
// a navigation.
const SHELL = "/";
const NETWORK_TIMEOUT_MS = 3000;
const PASSTHROUGH = ["/api/", "/hooks/", "/internal/", "/f/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("shipwith-") && key !== CACHE) await caches.delete(key);
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (PASSTHROUGH.some((p) => url.pathname.startsWith(p))) return;

  if (request.mode === "navigate") {
    event.respondWith(page(event));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(immutable(request));
  } else {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});

/** Network first, with the cached shell as the fallback when offline or slow. */
function page(event) {
  const network = (async () => {
    const res = (await event.preloadResponse) ?? (await fetch(event.request));
    return { res, copy: isShell(res) ? res.clone() : null };
  })();
  // Keep the cached shell current with every page load (registered now, while the event is live).
  event.waitUntil(network.then(async ({ copy }) => copy && (await caches.open(CACHE)).put(SHELL, copy)).catch(() => {}));
  return networkOrShell(network.then(({ res }) => res));
}

/** Every app route serves the same SPA page; anything else (an image opened in a tab) isn't the shell. */
function isShell(res) {
  return res.ok && !res.redirected && !!res.headers.get("content-type")?.includes("text/html");
}

async function networkOrShell(network) {
  network.catch(() => {}); // a slow request that lost the race may still fail later
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch {
    // offline: fall through to the cache
  }
  return (await caches.match(SHELL)) ?? network;
}

async function immutable(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  // Never keep an HTML page under an asset's URL (a server's single-page fallback for a file that
  // isn't there): cached, it would stand in for that file until the cache is replaced.
  if (res.ok && !res.headers.get("content-type")?.includes("text/html")) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(request, copy));
  }
  return res;
}

async function staleWhileRevalidate(event, request) {
  const cached = await caches.match(request);
  const fresh = fetch(request)
    .then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
      }
      return res;
    })
    .catch(() => cached);
  if (cached) {
    event.waitUntil(fresh);
    return cached;
  }
  return fresh;
}
