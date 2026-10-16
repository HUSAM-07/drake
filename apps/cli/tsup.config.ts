import { defineConfig } from "tsup";

export default defineConfig({
  entry: { index: "src/index.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  noExternal: ["@drake/core"],
  banner: { js: "#!/usr/bin/env node" },
  clean: true,
  splitting: false,
});
