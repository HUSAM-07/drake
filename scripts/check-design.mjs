#!/usr/bin/env node
// Design-system guard for apps/web (see docs/DESIGN.md). Components may only use semantic tokens
// and the icon registry, so the palette and icon set stay in one place:
//   1. no raw colours (hex, rgb(), hsl(), oklch()) in components;
//   2. no raw Tailwind palette classes (text-neutral-500, bg-emerald-400, bg-black/40…);
//   3. no arbitrary var() classes ([var(--…)]): add a utility to the token layer instead;
//   4. icons only through components/icons.tsx (Phosphor), or icons-kobra.tsx for components/kobra/.
// Usage: node scripts/check-design.mjs [--report]   (--report lists violations but exits 0)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("../apps/web/src/", import.meta.url).pathname;
const report = process.argv.includes("--report");

// Files allowed to hold raw colours: third-party brand marks and illustrations, and the vendored
// dithercn engine (lib/dither: fallbacks for missing tokens and export defaults, never page colour).
const COLOR_OK = [/components\/brand-paths\.ts$/, /components\/Brand\.tsx$/, /components\/illustrations\//, /lib\/theme\.ts$/, /lib\/dither\//];
const ICON_REGISTRY = /components\/icons(-kobra)?\.tsx$/;

const PALETTE = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL = "bg|text|border|ring|fill|stroke|from|to|via|shadow|outline|divide|decoration|placeholder|caret|accent|ring-offset";
const rules = [
  { name: "raw colour", re: /#(?!\d{4}\b)[0-9a-fA-F]{3,8}\b(?![-\w])|\b(?:rgba?|hsla?|oklch|oklab)\(\s*[\d.]/g, skip: (f) => COLOR_OK.some((r) => r.test(f)) },
  { name: "palette class", re: new RegExp(`(?<![\\w-])(?:${UTIL})-(?:(?:${PALETTE})-\\d{2,3}|black|white)(?![\\w-])`, "g") },
  // Any var() inside an arbitrary value ([var(--x)], shadow-[0_0_0_1px_var(--x)], bg-(--x)), except Radix's own.
  { name: "arbitrary var()", re: /\[[^\]\s"'`]*var\(--(?!radix-)[\w-]+\)[^\]\s"'`]*\]|(?<![\w-])(?:bg|text|border|ring|fill|stroke|shadow|outline|from|to|via|divide|rounded|w|h|size|origin|inset-ring)-\(--(?!radix-)[\w-]+\)/g },
  { name: "icon import", re: /from\s+["'](?:lucide-react|@phosphor-icons\/react|@remixicon\/react|@tabler\/icons-react|react-icons[^"']*|@heroicons\/react[^"']*|@radix-ui\/react-icons)["']/g, skip: (f) => ICON_REGISTRY.test(f) },
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(tsx|ts)$/.test(name)) yield p;
  }
}

const found = new Map();
for (const file of files(ROOT)) {
  const rel = relative(ROOT, file);
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    // Comments may mention colours ("#000 is opaque here") without using them.
    const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
    for (const rule of rules) {
      if (rule.skip?.(rel)) continue;
      for (const m of code.matchAll(rule.re)) {
        const k = `${rule.name}`;
        if (!found.has(k)) found.set(k, []);
        found.get(k).push(`${rel}:${i + 1}  ${m[0]}`);
      }
    }
  });
}

let total = 0;
for (const [rule, hits] of found) {
  total += hits.length;
  console.log(`\n${rule}: ${hits.length}`);
  for (const h of hits.slice(0, report ? 400 : 40)) console.log(`  ${h}`);
}
console.log(total ? `\n${total} design-system violation${total === 1 ? "" : "s"}.` : "design system: clean");
process.exit(total && !report ? 1 : 0);
