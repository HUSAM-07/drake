import { readFileSync } from "node:fs";
import { defineConfig } from "tsup";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig({
  entry: { index: "src/index.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  noExternal: ["@shipwith/core"],
  banner: { js: "#!/usr/bin/env node" },
  clean: true,
  splitting: false,
  define: { __SHIPWITH_VERSION__: JSON.stringify(version) },
});
