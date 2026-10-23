// Test fixture: the slice of the Supabase Management API shipwith uses, backed by a real Postgres
// (run one with: podman run -d --name shipwith-pg -e POSTGRES_PASSWORD=postgres -p 54329:5432 postgres:16-alpine).
// Mounted by fake-openrouter.mjs under /supabase. POST /supabase/__reset reseeds the demo data
// from the migration design video: users with an org, projects, messages.
import pg from "pg";

const PG_URL = process.env.FAKE_PG_URL ?? "postgres://postgres:postgres@127.0.0.1:54329/postgres";
export const FAKE_PROJECT = { id: "acmeprodref0000000001", ref: "acmeprodref0000000001", name: "acme-prod", region: "eu-west-2", organization_id: "org_fake", status: "ACTIVE_HEALTHY" };

const NAMES = ["Ava Chen", "Liam Patel", "Noah Kim", "Mia Rossi", "Leo Novak", "Ella Brooks", "Kai Tanaka", "Nina Petrova", "Sam Rivera", "Zoe Park", "Omar Haddad", "Ivy Laurent"];
const ORGS = ["acme", "globex", "initech"];
const PROJECTS = ["Website redesign", "Billing v2", "Mobile app", "Onboarding", "Help centre", "Design system", "Data export", "Pricing page", "Search"];
const BODIES = ["Moving standup to 10", "Pushed the new header", "Who owns the logo files?", "Invoices look right now", "Let's ship it Friday", "Can you review the copy?", "Shipped to staging", "Fixed the login redirect"];

const SEED = `
drop schema if exists public cascade;
create schema public;
create table users (id uuid primary key default gen_random_uuid(), name text not null, email text not null unique, org text not null, created_at timestamptz not null default now());
create table projects (id uuid primary key default gen_random_uuid(), name text not null, owner uuid not null references users(id), created_at timestamptz not null default now());
create table messages (id uuid primary key default gen_random_uuid(), project_id uuid not null references projects(id), body text not null, created_at timestamptz not null default now());
insert into users (name, email, org)
  select n.name || case when g = 0 then '' else ' ' || g end,
         lower(replace(n.name, ' ', '.')) || g || '@' || o.org || '.io',
         o.org
    from unnest(array[${NAMES.map((n) => `'${n}'`).join(",")}]) with ordinality n(name, i)
    cross join generate_series(0, 9) g
    cross join lateral (select (array['${ORGS.join("','")}'])[1 + (n.i + g) % 3] as org) o;
insert into projects (name, owner)
  select p.name, (select id from users order by name offset (p.i * 7) % 120 limit 1)
    from unnest(array[${PROJECTS.map((n) => `'${n}'`).join(",")}]) with ordinality p(name, i);
insert into messages (project_id, body)
  select (select id from projects order by name offset g % 9 limit 1), (array[${BODIES.map((b) => `'${b.replace(/'/g, "''")}'`).join(",")}])[1 + g % 8]
    from generate_series(1, 3000) g;
analyze;
`;

async function run(sql) {
  const client = new pg.Client({ connectionString: PG_URL });
  await client.connect();
  try {
    const res = await client.query(sql);
    const list = Array.isArray(res) ? res : [res];
    // Like Supabase: the rows of the last statement that returned rows (COMMIT/ROLLBACK return none).
    const withRows = list.filter((r) => r.command === "SELECT" || (r.rows && r.rows.length));
    return (withRows[withRows.length - 1] ?? list[list.length - 1])?.rows ?? [];
  } finally {
    await client.end().catch(() => {});
  }
}

export async function handleSupabase(req, url, raw, json) {
  const path = url.pathname.replace(/^\/supabase/, "");
  if (path === "/__reset" && req.method === "POST") {
    await run(SEED);
    return json(200, { ok: true });
  }
  if (!(req.headers.authorization ?? "").startsWith("Bearer sbp_")) return json(401, { message: "Unauthorized" });
  if (path === "/v1/projects" && req.method === "GET") return json(200, [FAKE_PROJECT]);
  const m = path.match(/^\/v1\/projects\/([^/]+)\/database\/query$/);
  if (m && req.method === "POST") {
    if (m[1] !== FAKE_PROJECT.ref) return json(404, { message: "Project not found" });
    const { query, read_only } = JSON.parse(raw || "{}");
    try {
      // Slow statements down a little so the live card has something to show, like a real network hop.
      if (!read_only && process.env.FAKE_PG_DELAY_MS) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_PG_DELAY_MS)));
      const rows = await run(read_only ? `begin transaction read only;\n${query};\ncommit;` : query);
      return json(201, rows);
    } catch (err) {
      return json(400, { message: `Failed to run sql query: ERROR:  ${err.code ?? ""}: ${err.message}` });
    }
  }
  return json(404, { message: `fake supabase: no route ${req.method} ${path}` });
}
