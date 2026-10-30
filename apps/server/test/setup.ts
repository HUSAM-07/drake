// Runs before every test file: the schema, as `wrangler d1 migrations apply` would build it.
import { applyD1Migrations, env } from "cloudflare:test";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
