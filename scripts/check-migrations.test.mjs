// node --test scripts/check-migrations.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { destructive, pendingFrom } from "./check-migrations.mjs";

test("additive SQL passes, with destructive words only in comments or strings", () => {
  for (const sql of [
    "CREATE TABLE a (x TEXT);",
    "-- we never DROP TABLE here\nALTER TABLE bots ADD COLUMN y TEXT;",
    "INSERT INTO t (v) VALUES ('DELETE FROM users');",
    "INSERT INTO t (v) VALUES ('it''s UPDATE x SET y');",
    "/* UPDATE x SET y */ CREATE INDEX IF NOT EXISTS i ON t(x);",
  ])
    assert.deepEqual(destructive(sql), [], sql);
});

test("drops, renames, deletes and rewrites are refused, in any case", () => {
  assert.deepEqual(destructive("DROP TABLE old;"), ["drops a table"]);
  assert.deepEqual(destructive("alter table bots drop column provider;"), ["drops a column"]);
  assert.deepEqual(destructive("ALTER TABLE bots RENAME COLUMN a TO b;"), ["renames a table or column (running code still uses the old name)"]);
  assert.deepEqual(destructive("DELETE FROM sessions WHERE x < 1;"), ["deletes rows"]);
  assert.deepEqual(destructive("UPDATE bots SET model = NULL;"), ["rewrites rows"]);
  assert.deepEqual(destructive("INSERT OR REPLACE INTO t VALUES (1);"), ["replaces rows"]);
});

test("reads the pending names from wrangler's table, and none when there are none", () => {
  assert.deepEqual(pendingFrom("Migrations to be applied:\n│ 0012_connections.sql │\n├──┤\n│ 0013_pipeline_v2.sql │\n│ 0013_pipeline_v2.sql │"), ["0012_connections.sql", "0013_pipeline_v2.sql"]);
  assert.deepEqual(pendingFrom("✅ No migrations to apply!"), []);
});

