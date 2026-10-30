import { readFileSync } from "node:fs";
import { defineConfig, type Options } from "tsup";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

const shared: Options = {
  format: ["esm"],
  platform: "node",
  target: "node22",
  noExternal: ["@shipwith/core"],
  banner: { js: "#!/usr/bin/env node" },
  splitting: false,
  define: { __SHIPWITH_VERSION__: JSON.stringify(version) },
};

export default defineConfig([
  // The CLI. Cleaning keeps runner.mjs, which the second build writes alongside.
  { ...shared, entry: { index: "src/index.ts" }, clean: ["!runner.mjs"] },
  // dist/runner.mjs: the runner alone (no ink, no React), which the Mac app bundles and runs with Electron as Node.
  { ...shared, entry: { runner: "src/runner-entry.ts" }, clean: false, outExtension: () => ({ js: ".mjs" }) },
]);
