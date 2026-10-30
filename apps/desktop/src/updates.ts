// Updates from dl.shipwith.si (R2) through electron-updater's generic provider: latest-mac.yml and
// the zip Squirrel.Mac installs from (electron-builder.yml `publish`). Nothing downloads or
// installs on its own: we check 15 s after launch and every 4 h, then the menu bar and the web
// sidebar offer the update. Installing stops the runner first. If the app comes back on the old
// version, that version isn't offered automatically again.
import { app } from "electron";
import { autoUpdater } from "electron-updater";
import type { DesktopUpdateState } from "@shipwith/core";
import { CHANNEL, isDev } from "./config";
import { loadPrefs, savePrefs } from "./pairing";

const FIRST_CHECK_MS = 15_000;
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

export class Updater {
  private current: DesktopUpdateState = { state: "idle" };
  private timers: ReturnType<typeof setTimeout>[] = [];
  /** The running check was asked for (menu bar, web app): its errors are shown, a scheduled one's only logged. */
  private manual = false;

  constructor(
    private readonly onState: (s: DesktopUpdateState) => void,
    /** Runs before quitAndInstall: stops the runner. */
    private readonly beforeInstall: () => Promise<void>,
    private readonly log: (line: string) => void,
  ) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.channel = CHANNEL;
    autoUpdater.logger = { info: log, warn: log, error: log, debug: () => {} };
    autoUpdater.on("checking-for-update", () => this.set({ state: "checking" }));
    autoUpdater.on("update-not-available", () => this.set({ state: "idle" }));
    autoUpdater.on("update-available", (i) => {
      if (i.version === loadPrefs().failedUpdate) return this.set({ state: "idle" });
      this.set({ state: "available", version: i.version });
    });
    autoUpdater.on("download-progress", (p) => this.current.state !== "idle" && "version" in this.current && this.set({ state: "downloading", version: this.current.version, percent: Math.round(p.percent) }));
    autoUpdater.on("update-downloaded", (i) => this.set({ state: "ready", version: i.version }));
    autoUpdater.on("error", (err) => {
      if (this.manual || this.current.state === "downloading") this.set({ state: "error", message: err.message.split("\n")[0] });
      else this.set({ state: "idle" });
    });

    // quitAndInstall last time, but we're still on the old version: the install failed.
    const { installing } = loadPrefs();
    if (installing && installing !== app.getVersion()) {
      savePrefs({ installing: undefined, failedUpdate: installing });
      this.current = { state: "error", message: `The update to ${installing} didn't install. Download it from shipwith.si.` };
    } else if (installing) savePrefs({ installing: undefined });
  }

  get state(): DesktopUpdateState {
    return this.current;
  }

  /** Only the installed app updates; `pnpm dev` runs from source. */
  get enabled(): boolean {
    return !isDev;
  }

  schedule(): void {
    if (!this.enabled) return;
    this.timers.push(setTimeout(() => void this.check(false), FIRST_CHECK_MS));
    this.timers.push(setInterval(() => void this.check(false), CHECK_EVERY_MS));
  }

  async check(manual = true): Promise<void> {
    if (!this.enabled) return this.set({ state: "error", message: "Updates work in the installed app only." });
    if (this.current.state === "downloading" || this.current.state === "ready") return;
    this.manual = manual;
    await autoUpdater.checkForUpdates().catch(() => {}); // the error event reports it
  }

  async download(): Promise<void> {
    if (this.current.state !== "available") return;
    this.set({ state: "downloading", version: this.current.version, percent: 0 });
    await autoUpdater.downloadUpdate().catch(() => {});
  }

  async install(): Promise<void> {
    if (this.current.state !== "ready") return;
    savePrefs({ installing: this.current.version });
    await this.beforeInstall();
    autoUpdater.quitAndInstall(false, true);
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
  }

  private set(s: DesktopUpdateState) {
    this.current = s;
    this.onState(s);
  }
}
