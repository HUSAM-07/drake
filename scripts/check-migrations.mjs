#!/usr/bin/env node
// The deploy workflow's migration guard. It reads `wrangler d1 migrations list --remote` on stdin,
// takes the migrations still to be applied, and refuses any that drop or rewrite data: those run
// unattended on every deploy, so they must only add (tables, columns, indexes, inserts). A
// destructive one is applied by hand first (wrangler d1 migrations apply DB --remote --env=""),
// after which it's no longer pending and the deploy goes through.
//
//   npx wrangler d1 migrations list DB --remote --env="" | node scripts/check-migrations.mjs
//   node scripts/check-migrations.mjs 0012_connections.sql 0013_pipeline_v2.sql   # check files by name
import { readFileSync } from "node:fs";

const dir = new URL("../apps/server/migrations/", import.meta.url);

/** What a migration may not do unattended, with the reason shown. */
const DESTRUCTIVE = [
  [/\bDROP\s+TABLE\b/i, "drops a table"],
  [/\bALTER\s+TABLE\s+\S+\s+DROP\b/i, "drops a column"],
  [/\bALTER\s+TABLE\s+\S+\s+RENAME\b/i, "renames a table or column (running code still uses the old name)"],
  [/\bDELETE\s+FROM\b/i, "deletes rows"],
  [/\bUPDATE\s+\S+\s+SET\b/i, "rewrites rows"],
  [/\bREPLACE\s+INTO\b|\bINSERT\s+OR\s+REPLACE\b/i, "replaces rows"],
];

/** SQL without comments or string literals, so a word in either never trips the guard. */
export function stripSql(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/'(?:[^']|'')*'/g, "''");
}

/** The reasons a migration's SQL isn't safe to run unattended (empty: it only adds). */
export function destructive(sql) {
  const body = stripSql(sql);
  return DESTRUCTIVE.filter(([re]) => re.test(body)).map(([, why]) => why);
}

/** Migration file names in wrangler's "to be applied" table (none when it says so). */
export function pendingFrom(listing) {
  return [...new Set(listing.match(/\b\d{4}_[A-Za-z0-9_-]+\.sql\b/g) ?? [])];
}

async function main() {
  const args = process.argv.slice(2);
  let names = args;
  if (!names.length) {
    const listing = readFileSync(0, "utf8");
    if (!/Migrations to be applied|No migrations to apply/i.test(listing)) {
      console.error("check-migrations: couldn't read wrangler's migration list:\n" + listing.slice(0, 2000));
      process.exit(2);
    }
    names = pendingFrom(listing);
  }
  if (!names.length) {
    console.log("No migrations to apply.");
    return;
  }
  const bad = [];
  for (const name of names) {
    let sql;
    try {
      sql = readFileSync(new URL(name, dir), "utf8");
    } catch {
      console.error(`check-migrations: ${name} is pending in D1 but missing from apps/server/migrations.`);
      process.exit(2);
    }
    const why = destructive(sql);
    console.log(`${why.length ? "✗" : "✓"} ${name}${why.length ? `: ${why.join("; ")}` : ""}`);
    if (why.length) bad.push(name);
  }
  if (bad.length) {
    console.error(`\n${bad.join(", ")} would change existing data unattended. Apply it by hand first:\n  cd apps/server && npx wrangler d1 migrations apply DB --remote --env=""\nthen re-run this deploy.`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
