import { defineConfig } from "tsup";

// Two bundles: the worker/bridge process, and the workflow code (loaded by Temporal's
// sandbox via workflowsPath). @shipwith/core is inlined into both.
export default defineConfig({
  entry: { main: "src/main.ts", workflows: "src/workflows.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  noExternal: ["@shipwith/core"],
  external: [/^@temporalio\//],
  clean: true,
  sourcemap: true,
  splitting: false,
});
