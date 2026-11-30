#!/usr/bin/env node
// Design-system guard for apps/web (see docs/DESIGN.md). Components may only use semantic tokens
// and the icon registry, so the palette and icon set stay in one place:
//   1. no raw colours (hex, rgb(), hsl(), oklch()) in components;
//   2. no raw Tailwind palette classes (text-neutral-500, bg-emerald-400, bg-black/40…);
//   3. no arbitrary var() classes ([var(--…)]): add a utility to the token layer instead;
//   4. icons only through components/icons.tsx (Phosphor), or icons-kobra.tsx for components/kobra/;
//   5. no colours in inline styles (style={{ color: "var(--x)" }}): use a token class (lib/tones.ts);
//   6. no doubled prefixes (text-text-tertiary): they name a token that doesn't exist.
// Usage: node scripts/check-design.mjs [--report]   (--report lists violations but exits 0)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("../apps/web/src/", import.meta.url).pathname;
const report = process.argv.includes("--report");

// Files allowed to hold raw colours: third-party brand marks and illustrations, the vendored
// dithercn engine (lib/dither: fallbacks for missing tokens and export defaults, never page colour),
// and vendored agentsUI components (components/ui/*-clean.tsx: their colours are fallbacks behind
// --aui-* tokens, which index.css points at ours).
const COLOR_OK = [/components\/brand-paths\.ts$/, /components\/Brand\.tsx$/, /components\/illustrations\//, /lib\/theme\.ts$/, /lib\/dither\//, /components\/ui\/[\w-]+-clean\.tsx$/];
const ICON_REGISTRY = /components\/icons(-kobra)?\.tsx$/;

const PALETTE = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL = "bg|text|border|ring|fill|stroke|from|to|via|shadow|outline|divide|decoration|placeholder|caret|accent|ring-offset";
const rules = [
  // `_rgb(` too: inside an arbitrary value (shadow-[0_1px_0_rgb(…)]) the `_` hides it from a \b.
  { name: "raw colour", re: /#(?!\d{4}\b)[0-9a-fA-F]{3,8}\b(?![-\w])|(?:\b|_)(?:rgba?|hsla?|oklch|oklab)\(\s*[\d.]/g, skip: (f) => COLOR_OK.some((r) => r.test(f)) },
  // The app only: charts and the /brand demos pass series colours as data, and the avatar
  // editor draws the avatar palette (its own, by design).
  { name: "inline style colour", re: /\b(?:color|background(?:Color)?|border(?:Color)?|fill|stroke|outlineColor|boxShadow)\s*:\s*["'`](?:var\(|#|rgb|hsl|oklch)/g, skip: (f) => COLOR_OK.some((r) => r.test(f)) || /^(?:components\/kobra\/|components\/avatar\/|pages\/brand\/|pages\/BrandPage\.tsx$)/.test(f) },
  { name: "doubled prefix", re: /(?<![\w-])(?:[a-z-]+:)*(?:text|bg)-(?:text|bg)-[a-z]/g },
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
