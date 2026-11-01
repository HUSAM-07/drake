import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/**
 * Emits /sw.js from ./sw.js with the build's files to precache. The version is a hash of the
 * page and the (content-hashed) file names, so every deploy that changes anything installs a
 * fresh cache and drops the old one.
 */
function serviceWorker(): Plugin {
  return {
    name: "shipwith-service-worker",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle)
        .filter((f) => f.startsWith("assets/"))
        .map((f) => `/${f}`)
        .sort();
      const precache = ["/", "/manifest.webmanifest", "/favicon.svg", "/brand/shipwith-icon-192.png", ...assets];
      const page = bundle["index.html"];
      const html = page?.type === "asset" ? String(page.source) : "";
      const version = createHash("sha256").update(html).update(precache.join("\n")).digest("hex").slice(0, 12);
      const source = readFileSync(new URL("./sw.js", import.meta.url), "utf8")
        .replace("__VERSION__", version)
        .replace("__PRECACHE__", JSON.stringify(precache));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

// The built SPA is served by the app server Worker as static assets.
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  // "@/…" is src/, the alias shadcn and the registries' components import through.
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { outDir: "../server/public", emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", ws: true, changeOrigin: true },
      "/hooks": "http://127.0.0.1:8787",
      "/download": "http://127.0.0.1:8787",
    },
  },
});
