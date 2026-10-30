// Merges the per-arch electron-updater manifests into the one latest-mac.yml clients read:
//   node merge-manifests.mjs <arm64 latest-mac.yml> <x64 latest-mac-x64.yml> <out>
// electron-builder writes one per build, each listing only its own zip and dmg under `files:`;
// clients pick their arch from the merged `files` list. The top-level path/sha512 (legacy clients)
// stay the arm64 ones. The format is electron-builder's fixed layout, so no YAML library is needed.
import { readFileSync, writeFileSync } from "node:fs";

const [arm, x64, out] = process.argv.slice(2);
if (!arm || !x64 || !out) {
  console.error("usage: merge-manifests.mjs <arm64.yml> <x64.yml> <out.yml>");
  process.exit(2);
}

/** The `files:` entries (each "  - url: …" item with its indented lines) and the rest of the file. */
function split(text) {
  const lines = text.replace(/\r\n/g, "\n").trimEnd().split("\n");
  const start = lines.indexOf("files:");
  if (start === -1) throw new Error("no files: list");
  let end = start + 1;
  while (end < lines.length && /^\s/.test(lines[end])) end++;
  return { before: lines.slice(0, start + 1), items: lines.slice(start + 1, end), after: lines.slice(end) };
}

const a = split(readFileSync(arm, "utf8"));
const b = split(readFileSync(x64, "utf8"));
const va = a.before.concat(a.after).find((l) => l.startsWith("version:"));
const vb = b.before.concat(b.after).find((l) => l.startsWith("version:"));
if (va !== vb) throw new Error(`versions differ: ${va} vs ${vb}`);
writeFileSync(out, [...a.before, ...a.items, ...b.items, ...a.after].join("\n") + "\n");
console.log(`${out}: ${a.items.filter((l) => l.startsWith("  - ")).length} + ${b.items.filter((l) => l.startsWith("  - ")).length} files`);
