# 05 · The shipwith Mac app

Status: proposal (2026-10-30). Phase **P5**. Independent of P1-P4 (it hosts their UI when they land).

## 0. Why a Mac app

Subscriptions (Claude Max, ChatGPT plans, Cursor…) may only run through the vendor's own CLI on the
user's own machine. Today that means `npx shipwith login && npx shipwith runner` in a terminal that
must stay open. The Mac app makes that invisible: install the DMG, sign in once, and your machine is
a runner that stays online from the menu bar, sees your local CLIs, and previews `localhost`.

What T3 Code does (from `apps/desktop`, `scripts/build-desktop-artifact.ts`): Electron 44 +
electron-builder 26 + electron-updater; the main process spawns the server as a child using
Electron's own binary as Node (`ELECTRON_RUN_AS_NODE=1`), passes config on fd 3, supervises it;
PATH is read from a login shell; DMG and zip per arch, signed with a Developer ID certificate and
notarized with an App Store Connect API key; updates from GitHub Releases. We copy that shape with
two differences: our window loads the hosted app (our server is Cloudflare, not local), and updates
come from R2.

## 1. Process model

```mermaid
flowchart TB
  subgraph App["shipwith.app"]
    M["Main process<br/>window · tray · updater · IPC · PATH · safeStorage"]
    PR["Preload (sandboxed)<br/>window.shipwithDesktop"]
    RW["Renderer: https://app.shipwith.si<br/>(contextIsolation, sandbox, no node)"]
    WCV["WebContentsView ×n<br/>localhost previews (own session partition)"]
    RC["Runner child<br/>Electron-as-Node: runner.mjs<br/>config on fd 3"]
  end
  CLIs["claude · codex · cursor-agent · opencode · gemini<br/>(user's installs, user's logins)"]
  CF["Cloudflare: Worker + AccountHub"]
  R2["dl.shipwith.si (R2)<br/>latest-mac.yml · zips"]

  M <-->|IPC, origin-checked| PR <--> RW
  M -->|spawn, supervise, SIGTERM| RC
  RC -->|outbound WS, ticketed| CF
  RW -->|HTTPS| CF
  RC -->|spawn| CLIs
  M -->|bounds from renderer| WCV
  M -->|electron-updater generic| R2
```

## 2. Package layout (`apps/desktop`)

```
apps/desktop/
  package.json            electron, electron-builder, electron-updater; "main": "dist/main.cjs"
  electron-builder.yml    static config (§6)
  build/                  entitlements.mac.plist, icon.icns, dmg-background.png (@1x, @2x)
  src/
    main.ts               app lifecycle, single-instance lock, deep links
    window.ts             BrowserWindow (hiddenInset title bar, traffic lights), navigation lock
    preload.ts            contextBridge: window.shipwithDesktop (bundled self-contained)
    ipc.ts                handlers; every one checks event.senderFrame.url origin
    runner.ts             spawn/supervise the runner child, status stream
    pairing.ts            mint and store runner credentials (safeStorage)
    shell-env.ts          login-shell PATH hydration
    preview.ts            WebContentsView manager for localhost previews
    tray.ts               menu bar item
    updates.ts            electron-updater wrapper and state machine
    cli-shim.ts           "Install the shipwith command"
  test/                   vitest: shell-env parsing, supervisor backoff, origin checks
```

The runner code is not copied: `apps/cli` builds a `dist/runner.mjs` entry that both the npm CLI and
the Mac app use. The Mac app bundles it inside `app.asar` and runs it with Electron's Node.

## 3. Pairing and credentials

The renderer is already signed in to `app.shipwith.si` (token in `localStorage`). On first launch:

1. Renderer detects `window.shipwithDesktop` and shows "Use this Mac for your agents?" (on by default).
2. On yes, the renderer calls the existing `POST /api/runners` with `{ name: <hostname>, kind:
   "desktop" }` and passes the returned runner secret to `shipwithDesktop.runner.pair(secret)`.
3. Main encrypts it with `safeStorage` (Keychain-backed) into `userData/runner.json` and starts the
   runner, passing `{ apiUrl, runnerId, secret, concurrency, passEnv }` on fd 3 (never argv or env,
   which other processes can read).
4. The runner reads config from fd 3 when `--config-fd 3` is given, else from
   `~/.config/shipwith/runner.json` as today. A CLI runner and the Mac app on the same machine are
   two runners; the Mac app offers to stop the CLI one.

Sign out in the web app → the renderer calls `shipwithDesktop.runner.unpair()` → main stops the child
and deletes the file; the server revokes the runner (existing close code 4401 path).

## 4. PATH and CLI discovery (T3 `DesktopShellEnvironment.ts`)

GUI apps on macOS get launchd's minimal PATH, so `claude` installed by npm, brew, mise or nvm isn't
found. At startup, before spawning the runner:

1. Run `$SHELL -ilc '<script>'` (fallback `/bin/zsh`) with a 5 s timeout. The script prints
   `__SW_ENV_<NAME>_START__`, `printenv NAME`, `__SW_ENV_<NAME>_END__` for `PATH`, `SSH_AUTH_SOCK`,
   `HOMEBREW_*`, `LANG`/`LC_*`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`. Markers make rc-file noise harmless.
2. Fallback: `/bin/launchctl getenv PATH` (2 s).
3. Merge: login-shell PATH first, then the inherited one, de-duplicated. If no locale is set, set
   `LC_CTYPE=en_US.UTF-8`.
4. The runner gets this env; its existing `ENV_ALLOW` allowlist still applies to agents.
5. Per-connection `binaryPath` override (01 §4) for anything still missing.

## 5. Window, tray, previews, IPC

- **Window**: `titleBarStyle: "hiddenInset"`, `trafficLightPosition`, `show: false` until
  `ready-to-show`, `backgroundThrottling: false`, `contextIsolation`, `sandbox`, `nodeIntegration:
  false`. `will-navigate` allows only `app.shipwith.si` (and `localhost:5173` in dev);
  `setWindowOpenHandler` → `shell.openExternal`. The preload sets `--desktop-titlebar-inset` so the
  web sidebar leaves room for the traffic lights (one CSS rule in the web app behind
  `[data-desktop]`).
- **Close ≠ quit**: closing the window keeps the runner online; the menu bar item shows
  `● Online · 1 job` / `○ Paused` / `⚠ Offline`, with Open shipwith, Pause runner, Check for updates,
  Quit. Settings: Launch at login (`app.setLoginItemSettings`).
- **Local previews**: the renderer's preview panel (04 §4) asks `shipwithDesktop.preview.open({ url,
  bounds })`; main creates a `WebContentsView` on a dedicated `persist:preview` session, only for
  `http://localhost|127.0.0.1:*`, and keeps it positioned via `preview.setBounds` (sent on resize from
  a `ResizeObserver`). Screenshot is `webContents.capturePage()`; console errors come from
  `webContents.on("console-message")`.
- **Bridge** (minimum, typed in `packages/core/src/desktop.ts` so the web app can import the type):

```ts
interface ShipwithDesktop {
  platform: "darwin"; version: string; channel: "latest" | "beta";
  runner: { status(): Promise<RunnerStatus>; onStatus(cb): () => void; pair(secret: string): Promise<void>;
            unpair(): Promise<void>; pause(on: boolean): Promise<void> };
  preview: { open(o: { url: string; bounds: Rect }): Promise<string>; setBounds(id: string, b: Rect): void;
             navigate(id: string, url: string): void; close(id: string): void;
             screenshot(id: string): Promise<string /* data URL */>; onEvent(cb): () => void };
  updates: { state(): Promise<UpdateState>; check(): Promise<void>; download(): Promise<void>;
             install(): Promise<void>; onState(cb): () => void };
  pickFolder(): Promise<string | null>; openExternal(url: string): Promise<void>;
  setBadge(n: number): void; openTerminal(command: string): Promise<void>;   // Terminal.app with the command typed
}
```

- **Deep links**: `shipwith://` registered; `open-url` routes `shipwith://app/...` into the window.

## 6. Build, sign, notarize, update

`electron-builder.yml` (from T3's generated config, trimmed):

```yaml
appId: si.shipwith.desktop
productName: shipwith
artifactName: shipwith-${version}-${arch}.${ext}
electronLanguages: [en-US]
files: ["dist/**", "runner/**", "!**/*.map"]
mac:
  target: [dmg, zip]              # zip is required: Squirrel.Mac updates from it
  category: public.app-category.developer-tools
  hardenedRuntime: true
  entitlements: build/entitlements.mac.plist
  entitlementsInherit: build/entitlements.mac.plist
  protocols: [{ name: shipwith, schemes: [shipwith] }]
  extendInfo:
    NSLocalNetworkUsageDescription: "shipwith previews the dev servers your agents start."
dmg:
  title: "shipwith ${version}"    # Finder caches DMG backgrounds by volume name
  window: { width: 640, height: 432 }
  contents: [{ x: 166, y: 214, type: file }, { x: 474, y: 214, type: link, path: /Applications }]
publish:
  provider: generic
  url: https://dl.shipwith.si/desktop/${channel}
```

Entitlements (non-restricted, so no provisioning profile): `cs.allow-jit`,
`cs.allow-unsigned-executable-memory`, `cs.disable-library-validation` (agents load native addons
signed by other teams), `device.audio-input` (the app already has voice input, and child processes
inherit the app's TCC identity).

**Updater**: `autoDownload = false`, `autoInstallOnAppQuit = false`, check 15 s after launch then
every 4 h (T3 checks every 4 min; we ship less often). The menu bar and the web sidebar show "Update
ready"; install stops the runner first (`SIGTERM`, 5 s grace), then `quitAndInstall()`. If the app
restarts on the old version, record it and don't retry automatically.

**CI** (`.github/workflows/release-desktop.yml`, on `desktop-v*` tags):

1. macOS runner, matrix `arm64` (first release) then `x64`.
2. `pnpm i --frozen-lockfile && pnpm --filter shipwith build && pnpm --filter @shipwith/desktop build`.
3. Write `APPLE_API_KEY` secret to `$RUNNER_TEMP/AuthKey_<id>.p8` and export its **path** (it must be a
   file path). Delete empty signing env vars (electron-builder treats empty as "on").
4. `electron-builder --mac --<arch> --publish never`; x64 renames `latest-mac.yml` → `latest-mac-x64.yml`.
5. `spctl -a -vvv -t install` and `xcrun stapler validate` on the DMG; mount it and launch the app with
   `--smoke-test` (exits 0 once the window and runner child are up).
6. Release job: merge the two manifests into one `latest-mac.yml`, upload zips, blockmaps and DMGs to
   R2 first, the manifest **last** (clients act on the manifest the moment it exists).

Secrets: `CSC_LINK` (base64 `.p12`), `CSC_KEY_PASSWORD`, `APPLE_API_KEY`, `APPLE_API_KEY_ID`,
`APPLE_API_ISSUER`, `R2` upload token. Needs O2 (Apple Developer Program). Until then, CI builds
unsigned artifacts for internal testing (`CSC_IDENTITY_AUTO_DISCOVERY=false`).

**Pitfalls to design for** (all hit by T3): empty signing vars, per-arch manifest collision, zip
needed for updates, child processes inheriting TCC permissions, unused native prebuilds slowing
notarization, sandboxed preloads must be single-file bundles, quit races with child processes,
DMG background caching, macOS 26 icon safe area (export the pre-Tahoe 1024 icon with a 100 px inset).

## 7. Dev loop

`pnpm --filter @shipwith/desktop dev`: builds main/preload with tsup in watch mode, runs Electron
against `http://localhost:5173` (the web dev server) and a local Worker at `localhost:8787`, with the
runner child pointed at it. Dev uses its own `userData` and the `shipwith-dev://` scheme so it can run
next to the installed app.

## 8. Work items (P5)

1. `apps/cli`: a `runner.mjs` build entry and `--config-fd` support; runner as a library with a status callback.
2. `apps/desktop` skeleton: main, window, preload, IPC with origin checks, deep links.
3. Pairing with `safeStorage`; runner supervisor (readiness = socket connected; backoff 0.5-10 s).
4. Shell env hydration with tests.
5. Tray, launch at login, close-to-tray.
6. Local previews in `WebContentsView` and the web side (`[data-desktop]` styles, bridge detection).
7. electron-builder config, icons and DMG background from the brand assets, unsigned local DMG.
8. Updater and the R2 feed; release workflow; signing once O2 is done.
9. Tests (06 §6): unit tests for shell-env, supervisor and origin checks; packaged-app smoke test in CI.
