// The preview origin's own pages: errors shown inside the preview frame instead of a bare status.

/** The per-preview session cookie. `__Host-` pins it to the exact preview hostname, path / and Secure. */
export const PREVIEW_COOKIE = "__Host-swp";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A small branded page; it follows the viewer's light or dark setting. */
export function errorPage(status: number, title: string, detail: string, link?: { href: string; label: string }): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;--bg:#ffffff;--fg:#262626;--muted:#6b6b6b;--accent:#0277b0}
@media (prefers-color-scheme:dark){:root{--bg:#161616;--fg:#f2f2f2;--muted:#a3a3a3;--accent:#1ba1e1}}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--fg);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:420px;padding:24px;text-align:center}
h1{font-size:18px;font-weight:600;letter-spacing:-.01em;margin:0 0 6px}
p{margin:0;color:var(--muted)}
a{display:inline-block;margin-top:16px;color:var(--accent);text-decoration:none;font-weight:500}
small{display:block;margin-top:20px;color:var(--muted);font-size:12px}
</style></head><body><main><h1>${esc(title)}</h1><p>${esc(detail)}</p>${link ? `<a href="${esc(link.href)}" target="_top">${esc(link.label)}</a>` : ""}<small>shipwith preview · ${status}</small></main></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
