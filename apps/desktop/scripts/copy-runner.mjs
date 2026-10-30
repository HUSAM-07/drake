// Copies the CLI's runner build (apps/cli/dist/runner.mjs) into runner/, which electron-builder
// packs (unpacked from the asar) and the app runs with Electron as Node.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";

const from = new URL("../../cli/dist/runner.mjs", import.meta.url);
const to = new URL("../runner/", import.meta.url);
if (!existsSync(from)) {
  console.error("apps/cli/dist/runner.mjs is missing. Build the CLI first: pnpm --filter shipwith build");
  process.exit(1);
}
mkdirSync(to, { recursive: true });
copyFileSync(from, new URL("runner.mjs", to));
console.log("runner/runner.mjs ← apps/cli/dist/runner.mjs");
