# 04 · Previews: see what the agent built, live

Status: proposal (2026-10-30). Phase **P4**. Independent of P1-P3.

## 0. Today

- **PR previews** work on the user's own Cloudflare (`wrangler versions upload --preview-alias`) or
  Vercel, and are posted on the PR. Hosted previews (WFP) are built but off.
- **No live preview** of anything running in the cloud Computer: it runs `sleep infinity`, declares
  no ports, and `Computer.fetch` only serves the terminal WebSocket. The puppeteer browser tool
  (`apps/server/src/browser.ts`) can't reach the container.
- `FilePreview` renders a single HTML file in a `srcdoc` sandbox, so multi-file sites and JS bundles
  don't load.
- Nothing previews the user's own `localhost` when work runs on their Mac.

## 1. Three preview sources, one panel

```mermaid
flowchart LR
  subgraph Panel["Preview panel (web or Mac app)"]
    P[URL bar · servers list ·<br/>device sizes · screenshot]
  end
  subgraph Cloud
    PO["*.preview.shipwith.si<br/>Worker preview router"]
    CDO[Computer DO]
    CT["container :3000, :5173 …"]
  end
  subgraph Mac["User's Mac"]
    WCV[WebContentsView<br/>Mac app only]
    LH["localhost:5173"]
    RN[runner]
  end
  PRV[PR preview URL<br/>your Cloudflare / Vercel]

  P -->|iframe| PO -->|signed cookie ok| CDO -->|getTcpPort(port).fetch| CT
  P -->|Mac app: native view| WCV --> LH
  P -.->|web + runner, phase 2:<br/>HTTP over runner WS| PO -.-> RN -.-> LH
  P -->|iframe or open| PRV
```

| Source | When | Transport | Phase |
|---|---|---|---|
| Cloud Computer port | work runs in the cloud Computer | preview origin → Computer DO → container port | P4 |
| This Mac's localhost | Mac app | native `WebContentsView`, no network hop | P5 |
| Runner localhost from the web | runner without the Mac app | preview origin → AccountHub → runner socket → local fetch | P4b (later) |
| PR preview | after a PR exists | the deploy's own URL | exists |

## 2. Cloud Computer previews

### 2.1 Routing

- Hostname: `<label>.preview.shipwith.si`, label = `c-<computerKey>-<port>` where `computerKey` is a
  random 12-char id stored on the Computer (not the account id). Example:
  `c-7k3m9qx2pdab-5173.preview.shipwith.si`.
- Worker route `*.preview.shipwith.si/*` (needs O3: wildcard DNS + certificate). In `index.ts`, a
  preview hostname short-circuits to `preview/router.ts` before Hono's app routes.
- Router: parse label → look up `computerKey → accountId` in KV (written when the Computer mints the
  key) → check access (§2.2) → `env.COMPUTER.get(id).fetch(req)` with header
  `x-shipwith-preview-port`.
- `Computer.fetch`: if the header is present, `this.container.getTcpPort(port).fetch(req)` (verify the
  exact API against the Containers docs during P4; `@cloudflare/containers`' `containerFetch(req, port)`
  is the fallback) with:
  - `Host` rewritten to `localhost:<port>` so dev servers that check the host (Vite's
    `server.allowedHosts`, Next) accept it; `X-Forwarded-Host` and `X-Forwarded-Proto` set to the
    preview origin.
  - WebSocket upgrades passed through (Vite/Next HMR connect to `location.host`, which is the preview
    origin, so HMR works through the proxy).
  - Activity renewal: each request extends the Computer's inactivity timer, so an open preview keeps
    the container awake (capped by the account's limit).
- Ports: 1024-65535 except the terminal's. Only ports something is listening on (§2.3) answer;
  others get a branded 502 page "Nothing is listening on port 5173 yet."

### 2.2 Access control

The preview runs code the agent wrote, so it gets its own origin and never sees app credentials.

1. The app asks `POST /api/computer/previews { port }` → `{ url, ticket }`. The ticket is an HMAC
   token (`pv1.<payload>.<sig>`: account, computerKey, port, exp = 60 s).
2. The panel loads `https://<label>.preview.shipwith.si/__shipwith/enter?t=<ticket>&to=/`.
3. The router verifies the ticket, sets cookie `__Host-swp` (HttpOnly, Secure, SameSite=None so it
   works inside the app's iframe, Partitioned/CHIPS, 12 h, bound to the label), and redirects to `to`.
4. Later requests need the cookie; missing or expired → 401 page with "Open from shipwith".
5. **Share link** (optional, off by default): a ticket with exp up to 7 days that anyone can open,
   listed and revocable in the panel.
6. For Browser Rendering (agent screenshots), the server mints a ticket and opens the `enter` URL
   from the headless browser.

Response hardening on the preview origin: strip `Set-Cookie` for `__Host-swp` from upstream, add
`X-Robots-Tag: noindex`, and never forward the app's `Authorization`.

### 2.3 Server discovery

- While the panel is open, the Computer runs `ss -ltnpH` every 5 s (exec) and reports
  `{ port, process, cwd? }` for listeners, excluding its own. The panel shows them as **Servers**
  cards ("vite · 5173 · Listening"), one click to open.
- The agent gets a tool `preview_url(port)` → the URL plus a note to bind `0.0.0.0` (the container
  reaches the port through its network interface, not loopback; detect `127.0.0.1`-only listeners
  and tell the agent).
- Project setting `coding.preview = { command: "pnpm dev", port: 5173, path: "/" }` lets the verify
  step (02 §4) start it.

## 3. Runner previews from the web (P4b, later)

For users without the Mac app: label `r-<runnerKey>-<port>`, router → `AccountHub` → the runner
socket, as a framed request/response (`preview.request { id, method, url, headers, body≤5MB }` →
`preview.response { id, status, headers, bodyChunks }`). The runner only fetches
`http://127.0.0.1:<port>` and only ports it sees listening. No WebSockets in v1 (no HMR; a
"Refresh" button). The Mac app makes this unnecessary for most users, so it waits.

## 4. The preview panel

A right-panel tab in chat, the Computer page and the task page (03 §6.2).

- **Empty state**: "No preview yet. Run a dev server, or open a URL." then **Servers** (discovered)
  and **Recent** cards.
- **Toolbar**: back, forward, reload, URL (shows `localhost:5173` style labels, not the long preview
  host), device widths (Desktop / 1024 / 768 / 390, rotate), open in new tab, **Screenshot**.
- **Screenshot**: the server takes it with Browser Rendering at the panel's width (the iframe is
  cross-origin, so the browser can't capture it). Then: attach to chat, attach to the spec, or post on
  the PR. The Mac app captures natively instead (`webContents.capturePage`).
- **Console** (Mac app only at first, via CDP on the native view): errors badge on the tab.
- Later: element pick → composer chip with a cropped screenshot (T3 "annotate"), PiP over chat.

## 5. Agent use

- `preview_url`, `preview_screenshot(url|port, width?)` → an image the agent can see, and
  `preview_console(port)` (Browser Rendering collects `console` and page errors).
- The verify step (02 §4) uses the same functions, so "it renders without console errors" becomes a
  check with evidence.

## 6. `FilePreview` fix

Multi-file HTML in `/workspace` opens through the same preview origin with a tiny static server
(`python3 -m http.server` started on demand in the folder, port chosen by the Computer), instead of
`srcdoc`. Single files keep `srcdoc`.

## 7. Work items (P4)

1. Wildcard route and DNS (needs O3), `preview/router.ts`, ticket mint/verify, cookie, KV mapping.
2. `Computer.fetch` port proxy with Host rewrite, WS passthrough, activity renewal; `ss` discovery.
3. API `POST /api/computer/previews`, `GET /api/computer/servers`.
4. `components/preview/*`: panel, servers list, toolbar, device widths, screenshot actions.
5. Agent tools `preview_url`, `preview_screenshot`, `preview_console`.
6. Tests (06): router and ticket unit tests in workerd; a container-free test with a fake Computer
   that serves a port; Playwright check that HMR survives the proxy (local `wrangler dev` + a Vite fixture).
