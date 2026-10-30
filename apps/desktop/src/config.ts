// Where the app points. Packaged: the hosted app. Unpackaged (`pnpm dev`): the web dev server on
// :5173 and the local Worker on :8787, with its own scheme and userData so it runs beside the
// installed app. SHIPWITH_APP_URL and SHIPWITH_API_URL override either.
import { app } from "electron";

export const isDev = !app.isPackaged;

export const APP_URL = (process.env.SHIPWITH_APP_URL ?? (isDev ? "http://localhost:5173" : "https://app.shipwith.si")).replace(/\/$/, "");
export const APP_ORIGIN = new URL(APP_URL).origin;
/** What the runner child talks to. The web app is served by the same Worker in production. */
export const API_URL = (process.env.SHIPWITH_API_URL ?? (isDev ? "http://localhost:8787" : APP_URL)).replace(/\/$/, "");
export const SCHEME = isDev ? "shipwith-dev" : "shipwith";
/** electron-updater channel; a beta build is published with `-c.publish.channel=beta`. */
export const CHANNEL: "latest" | "beta" = /-beta/.test(app.getVersion()) ? "beta" : "latest";
export const SMOKE_TEST = process.argv.includes("--smoke-test");
