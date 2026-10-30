#!/usr/bin/env node
// One-off backfill for migration 0012 (docs/plans/next-phase/01-runtimes.md §3.1): every
// "openrouter" / "llm:<provider>" connectors row becomes a connection, its key decrypted and
// re-encrypted under the connection's own AAD ("connection:<id>"), and every bot's provider + model
// becomes `model_selection`. Ids are derived (sha256 of account and kind, as the server's lazy
// migration in connections/store.ts derives them), so running this twice, or after the server has
// already migrated an account on first read, inserts nothing twice.
//
// Agent connections (Claude Code, Codex on a runner) aren't here: runners live in each account's
// Durable Object, and the server creates those connections on the runner's next hello.
//
//   SHIPWITH_ENCRYPTION_KEY=… node scripts/backfill-connections.mjs --remote            # writes the SQL, prints a summary
//   SHIPWITH_ENCRYPTION_KEY=… node scripts/backfill-connections.mjs --remote --apply    # and runs it
//   (--local for wrangler dev's database; --env dev for the dev environment)
import { execFileSync } from "node:child_process";
import { webcrypto as crypto } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const where = args.includes("--local") ? "--local" : args.includes("--remote") ? "--remote" : null;
const envIdx = args.indexOf("--env");
const envArgs = envIdx >= 0 ? ["--env", args[envIdx + 1]] : [];
const apply = args.includes("--apply");
const secret = process.env.SHIPWITH_ENCRYPTION_KEY ?? process.env.ENCRYPTION_KEY;
if (!where) {
  console.error("Say which database: --local or --remote");
  process.exit(2);
}
if (!secret) {
  console.error("Set SHIPWITH_ENCRYPTION_KEY to the server's ENCRYPTION_KEY");
  process.exit(2);
}

const cwd = new URL("../apps/server/", import.meta.url);
function d1(sql) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "DB", where, ...envArgs, "--json", "--command", sql], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  return JSON.parse(out)[0]?.results ?? [];
}

// ---- the server's crypto (apps/server/src/crypto.ts), in Node
const enc = new TextEncoder();
const b64url = (bytes) => Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) => new Uint8Array(Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64"));
const key = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode(secret)), "AES-GCM", false, ["encrypt", "decrypt"]);
async function decrypt(payload, aad) {
  const [iv, ct] = payload.split(".");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64url(iv), ...(aad ? { additionalData: enc.encode(aad) } : {}) }, key, fromB64url(ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function encrypt(value, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(value)));
  return `${b64url(iv)}.${b64url(ct)}`;
}

// ---- ids, as connections/store.ts derives them
const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";
async function legacyConnectionId(accountId, kind) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`${accountId}:${kind}`)));
  // The server hashes to hex and parses it back to bytes: the same bytes.
  return `con_${[...digest.slice(0, 10)].map((b) => CROCKFORD[b % 32]).join("")}`;
}

const LEGACY = {
  openrouter: { driver: "openrouter", flavor: null, label: "OpenRouter" },
  anthropic: { driver: "anthropic", flavor: null, label: "Anthropic" },
  openai: { driver: "openai-compatible", flavor: "openai", label: "OpenAI" },
  xai: { driver: "openai-compatible", flavor: "xai", label: "xAI" },
  litellm: { driver: "openai-compatible", flavor: "litellm", label: "LiteLLM" },
};
const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

const rows = d1(`SELECT account_id, kind, config_enc, public, created_at FROM connectors WHERE kind = 'openrouter' OR kind LIKE 'llm:%'`);
const statements = [];
const made = new Map(); // account:kind → connection id
let unreadable = 0;
for (const r of rows) {
  const provider = r.kind === "openrouter" ? "openrouter" : r.kind.slice(4);
  const d = LEGACY[provider];
  if (!d) continue;
  let old;
  try {
    old = await decrypt(r.config_enc);
  } catch {
    unreadable++;
    console.warn(`  ! ${r.account_id} ${r.kind}: can't decrypt with this key, skipped`);
    continue;
  }
  if (!old.key) continue;
  const id = await legacyConnectionId(r.account_id, r.kind);
  made.set(`${r.account_id}:${r.kind}`, id);
  let pub = {};
  try {
    pub = JSON.parse(r.public || "{}");
  } catch {}
  const publicJson = JSON.stringify({ last4: old.key.slice(-4), source: "backfill", legacyKind: r.kind, ...(pub.host ? { host: pub.host } : {}), ...(pub.label ? { keyLabel: pub.label } : {}) });
  const config = await encrypt({ apiKey: old.key, ...(old.baseUrl ? { baseUrl: old.baseUrl } : {}) }, `connection:${id}`);
  statements.push(
    `INSERT OR IGNORE INTO connections (id, account_id, driver, flavor, label, host, config_enc, public, created_at, updated_at) VALUES (${[id, r.account_id, d.driver, d.flavor, d.label, "any", config, publicJson, r.created_at, Date.now()].map(q).join(", ")});`,
  );
}

// Bots: provider + model → model_selection (only where the bot's connection exists or will).
const bots = d1(`SELECT id, account_id, provider, model FROM bots WHERE model_selection IS NULL`);
let botsDone = 0;
for (const b of bots) {
  const provider = b.provider ?? "openrouter";
  const kind = provider === "openrouter" ? "openrouter" : provider === "claude-code" ? "runner:claude-code" : `llm:${provider}`;
  // A plan bot's connection appears on its runner's next hello (same derived id).
  const id = made.get(`${b.account_id}:${kind}`) ?? (provider === "claude-code" ? await legacyConnectionId(b.account_id, kind) : null);
  if (!id) continue;
  statements.push(`UPDATE bots SET model_selection = ${q(JSON.stringify({ connectionId: id, model: b.model ?? "" }))} WHERE id = ${q(b.id)} AND model_selection IS NULL;`);
  botsDone++;
}

const dir = mkdtempSync(join(tmpdir(), "shipwith-backfill-"));
const file = join(dir, "backfill-connections.sql");
writeFileSync(file, `${statements.join("\n")}\n`);
console.log(`${made.size} connection(s) from ${rows.length} connectors row(s)${unreadable ? `, ${unreadable} unreadable` : ""}; ${botsDone} bot(s) get a model_selection.`);
console.log(`SQL: ${file}`);
if (apply && statements.length) {
  execFileSync("npx", ["wrangler", "d1", "execute", "DB", where, ...envArgs, "--file", file], { cwd, stdio: "inherit" });
  console.log("Applied.");
} else if (!apply) console.log("Dry run. Add --apply to run it.");
