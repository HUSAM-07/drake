import { describe, expect, it } from "vitest";
import { classifyStatement, parseMigration, splitSql, touchedColumns, withoutConcurrently } from "../src/sql";

const VIDEO = `
-- add_workspaces: move everything into workspaces
create table workspaces (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz default now());
insert into workspaces (name) select distinct org from users;
alter table users add column workspace_id uuid references workspaces;
update users set workspace_id = workspaces.id from workspaces where workspaces.name = users.org;
alter table projects rename column owner to created_by;
alter table projects add column workspace_id uuid references workspaces(id);
update projects set workspace_id = users.workspace_id from users where users.id = projects.created_by;
alter table messages add column workspace_id uuid references workspaces(id);
update messages m set workspace_id = p.workspace_id from projects p where p.id = m.project_id;
create index concurrently messages_workspace_id_idx on messages (workspace_id);
`;

describe("splitSql", () => {
  it("splits the video's migration into ten statements", () => {
    expect(splitSql(VIDEO)).toHaveLength(10);
  });
  it("keeps semicolons inside strings, quoted identifiers and dollar quotes", () => {
    const s = splitSql(`insert into t values ('a;b', 'it''s; fine'); create function f() returns void as $fn$ begin perform 1; end; $fn$ language plpgsql; select "we;ird" from t`);
    expect(s).toHaveLength(3);
    expect(s[1]).toContain("perform 1; end;");
  });
  it("ignores comments, including nested block comments and comment-only chunks", () => {
    expect(splitSql(`/* a; /* nested; */ still; */ select 1; -- trailing; comment\n;`)).toEqual(["/* a; /* nested; */ still; */ select 1"]);
  });
});

describe("classifyStatement", () => {
  it("labels schema and data statements with their table", () => {
    const st = parseMigration(VIDEO);
    expect(st.map((s) => [s.kind, s.table])).toEqual([
      ["Schema", "workspaces"],
      ["Data", "workspaces"],
      ["Schema", "users"],
      ["Data", "users"],
      ["Schema", "projects"],
      ["Schema", "projects"],
      ["Data", "projects"],
      ["Schema", "messages"],
      ["Data", "messages"],
      ["Schema", "messages"],
    ]);
    expect(st[9].index && st[9].concurrently).toBe(true);
  });
  it("handles schemas, quoting, CTEs and unknown statements", () => {
    expect(classifyStatement(`alter table if exists only public."Users" add column x int`).table).toBe("Users");
    expect(classifyStatement(`create unique index if not exists on billing.invoices (id)`).table).toBe("billing.invoices");
    expect(classifyStatement(`with x as (select 1) update accounts set a = 1`)).toMatchObject({ kind: "Data", table: "accounts" });
    expect(classifyStatement(`create extension if not exists pgcrypto`)).toMatchObject({ kind: "Schema", table: null });
  });
});

describe("touchedColumns and dry runs", () => {
  it("finds added, renamed, updated and indexed columns", () => {
    expect(touchedColumns(`alter table users add column workspace_id uuid, add column if not exists "role" text`)).toEqual(["workspace_id", "role"]);
    expect(touchedColumns(`alter table projects rename column owner to created_by`)).toEqual(["created_by"]);
    expect(touchedColumns(`update messages m set workspace_id = p.workspace_id, touched = true from projects p where p.id = m.project_id`)).toEqual(["workspace_id", "touched"]);
    expect(touchedColumns(`create index concurrently i on messages (workspace_id, created_at desc)`)).toEqual(["workspace_id", "created_at"]);
  });
  it("drops CONCURRENTLY for a transactional dry run", () => {
    expect(withoutConcurrently(`create index concurrently i on t (a)`)).toBe(`create index i on t (a)`);
  });
});
