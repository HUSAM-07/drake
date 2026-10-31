// The GitHub adapter's pipeline-v2 methods (02 §6) against a faked API: checks (re-runs, statuses,
// required contexts), remarks (bots flagged), reviews, merge answers, the PR lookup, and the new
// webhook events that poke the watch.
import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { github } from "../src";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

function fakeApi(routes: Record<string, (init: RequestInit) => Response>) {
  const calls: { url: string; method: string; body?: any; accept?: string }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined, accept: headers.accept });
    if (url.endsWith("/access_tokens")) return Response.json({ token: `ghs_${calls.length}`, expires_at: new Date(Date.now() + 3600e3).toISOString() });
    const path = url.replace("https://gh.test", "").split("?")[0];
    const route = routes[`${init.method ?? "GET"} ${path}`];
    return route ? route(init) : Response.json({ message: "Not Found" }, { status: 404 });
  }) as typeof fetch;
  return { gh: github({ appId: "1", slug: "shipwith", privateKey, webhookSecret: "s", apiBase: "https://gh.test", fetch: fake }), calls };
}

describe("checks", () => {
  it("newest run per name wins; statuses fill in; required contexts come from branch protection; CI reads use their own read-only token", async () => {
    const { gh, calls } = fakeApi({
      "GET /repos/o/r/commits/abc/check-runs": () =>
        Response.json({
          check_runs: [
            { id: 1, name: "test", status: "completed", conclusion: "failure", started_at: "2026-10-31T00:00:00Z", html_url: "u1" },
            { id: 2, name: "test", status: "completed", conclusion: "success", started_at: "2026-10-31T00:05:00Z", html_url: "u2" },
            { id: 3, name: "lint", status: "in_progress", conclusion: null, started_at: "2026-10-31T00:01:00Z", html_url: "u3" },
            { id: 4, name: "e2e", status: "completed", conclusion: "timed_out", started_at: "2026-10-31T00:01:00Z", html_url: "u4" },
          ],
        }),
      "GET /repos/o/r/commits/abc/status": () => Response.json({ statuses: [{ context: "vercel", state: "error", target_url: "v" }] }),
      "GET /repos/o/r/branches/main/protection/required_status_checks": () => Response.json({ contexts: ["test"] }),
    });
    expect(await gh.getChecks("42", "o/r", "abc", "main")).toEqual([
      { id: 2, name: "test", required: true, status: "success", url: "u2" },
      { id: 3, name: "lint", required: false, status: "pending", url: "u3" },
      { id: 4, name: "e2e", required: false, status: "failure", url: "u4" },
      { name: "vercel", required: false, status: "failure", url: "v" },
    ]);
    const tokenAsk = calls.find((c) => c.url.endsWith("/access_tokens"))!.body;
    expect(tokenAsk).toEqual({ repositories: ["r"], permissions: { checks: "read", actions: "read", statuses: "read", pull_requests: "read", metadata: "read" } });
  });

  it("without readable branch protection, nothing is required", async () => {
    const { gh } = fakeApi({ "GET /repos/o/r/commits/abc/check-runs": () => Response.json({ check_runs: [{ id: 1, name: "t", status: "completed", conclusion: "success" }] }) });
    expect((await gh.getChecks("42", "o/r", "abc", "main"))[0].required).toBe(false);
  });

  it("a failed log tail comes from the Actions job log, else the check's own output", async () => {
    const log = Array.from({ length: 300 }, (_, i) => `line ${i}`).join("\n");
    const { gh } = fakeApi({ "GET /repos/o/r/actions/jobs/9/logs": () => new Response(log), "GET /repos/o/r/check-runs/8": () => Response.json({ output: { title: "Lint", summary: "2 errors" } }) });
    const tail = await gh.getFailedLogTail("42", "o/r", 9, 5);
    expect(tail.split("\n")).toEqual(["line 295", "line 296", "line 297", "line 298", "line 299"]);
    expect(await gh.getFailedLogTail("42", "o/r", 8)).toBe("Lint\n\n2 errors");
  });
});

describe("PR conversation, reviews and merge", () => {
  it("remarks merge reviews and both comment kinds, oldest first, bots flagged, pending reviews skipped", async () => {
    const { gh } = fakeApi({
      "GET /repos/o/r/pulls/7/reviews": () => Response.json([
        { id: 1, state: "APPROVED", body: "", user: { login: "lead" }, author_association: "OWNER", submitted_at: "2026-10-31T00:03:00Z" },
        { id: 2, state: "PENDING", body: "draft", user: { login: "lead" }, author_association: "OWNER", submitted_at: null },
      ]),
      "GET /repos/o/r/pulls/7/comments": () => Response.json([{ id: 5, body: "Rename", path: "a.ts", line: 3, user: { login: "dev" }, author_association: "MEMBER", created_at: "2026-10-31T00:01:00Z" }]),
      "GET /repos/o/r/issues/7/comments": () => Response.json([{ id: 6, body: "Preview ready", user: { login: "vercel[bot]", type: "Bot" }, author_association: "NONE", created_at: "2026-10-31T00:02:00Z" }]),
    });
    const r = await gh.listRemarks("42", "o/r", 7, 0);
    expect(r.map((x) => [x.id, x.kind, x.bot ?? false])).toEqual([["rc5", "review_comment", false], ["ic6", "issue_comment", true], ["rv1", "review", false]]);
    expect(r[0]).toMatchObject({ path: "a.ts", line: 3, association: "MEMBER" });
    expect(r[2]).toMatchObject({ state: "APPROVED", author: "lead" });
  });

  it("reviews carry inline comments and the commit; a refused merge is an answer, not a throw", async () => {
    const { gh, calls } = fakeApi({
      "POST /repos/o/r/pulls/7/reviews": () => Response.json({ id: 77 }),
      "PUT /repos/o/r/pulls/7/merge": (init) => (JSON.parse(String(init.body)).sha === "good" ? Response.json({ merged: true, sha: "m1" }) : Response.json({ message: "Head branch was modified" }, { status: 409 })),
    });
    expect(await gh.submitReview("42", "o/r", 7, { event: "COMMENT", body: "b", comments: [{ path: "a.ts", line: 3, side: "RIGHT", body: "x" }], commitId: "abc" })).toEqual({ id: 77 });
    expect(calls.at(-1)!.body).toEqual({ event: "COMMENT", body: "b", comments: [{ path: "a.ts", line: 3, side: "RIGHT", body: "x" }], commit_id: "abc" });
    expect(await gh.merge("42", "o/r", 7, { method: "squash", sha: "good" })).toEqual({ merged: true, sha: "m1" });
    expect(await gh.merge("42", "o/r", 7, { method: "squash", sha: "stale" })).toEqual({ merged: false, message: "Head branch was modified" });
  });

  it("finds the open PR for a head branch, and diffs in diff format", async () => {
    const { gh, calls } = fakeApi({
      "GET /repos/o/r/pulls": () => Response.json([{ number: 3, html_url: "u", state: "open", head: { ref: "shipwith/x", sha: "h" }, mergeable: null, base: { ref: "main" } }]),
      "GET /repos/o/r/compare/main...h": () => new Response("diff --git a/x b/x"),
    });
    expect(await gh.findPullRequest("42", "o/r", "shipwith/x")).toMatchObject({ number: 3, headSha: "h", mergeable: null, baseBranch: "main" });
    expect(await gh.findPullRequest("42", "o/r", "other")).toBeNull();
    expect(calls.find((c) => c.url.includes("/pulls?"))!.url).toContain("head=o%3Ashipwith%2Fx");
    expect(await gh.compare("42", "o/r", "main", "h")).toBe("diff --git a/x b/x");
    expect(calls.at(-1)!.accept).toBe("application/vnd.github.diff");
  });

  it("the fingerprint changes when the PR or its checks do", async () => {
    let conclusion = "success";
    const { gh } = fakeApi({
      "GET /repos/o/r/pulls/7": () => Response.json({ number: 7, updated_at: "t1", head: { sha: "h" }, mergeable_state: "clean", state: "open" }),
      "GET /repos/o/r/commits/h/check-runs": () => Response.json({ check_runs: [{ name: "t", status: "completed", conclusion }] }),
    });
    const a = await gh.watchFingerprint("42", "o/r", 7);
    expect(await gh.watchFingerprint("42", "o/r", 7)).toBe(a);
    conclusion = "failure";
    expect(await gh.watchFingerprint("42", "o/r", 7)).not.toBe(a);
  });
});

describe("webhooks that poke the watch", () => {
  const { gh } = fakeApi({});
  const repo = { full_name: "o/r" };
  it.each([
    ["check_run", { action: "completed", repository: repo, check_run: { head_sha: "h", pull_requests: [{ number: 7 }] } }, { numbers: [7], sha: "h", reason: "check_run" }],
    ["check_suite", { action: "completed", repository: repo, check_suite: { head_sha: "h", pull_requests: [] } }, { numbers: [], sha: "h", reason: "check_suite" }],
    ["workflow_run", { action: "completed", repository: repo, workflow_run: { head_sha: "h", pull_requests: [{ number: 7 }] } }, { numbers: [7], sha: "h", reason: "workflow_run" }],
    ["status", { sha: "h", repository: repo }, { numbers: [], sha: "h", reason: "status" }],
    ["pull_request", { action: "synchronize", repository: repo, pull_request: { number: 7, head: { sha: "h2" } } }, { numbers: [7], sha: "h2", reason: "pull_request.synchronize" }],
    ["pull_request_review_comment", { action: "created", repository: repo, pull_request: { number: 7 } }, { numbers: [7], sha: null, reason: "review_comment" }],
    ["issue_comment", { action: "created", repository: repo, issue: { number: 7, pull_request: {} } }, { numbers: [7], sha: null, reason: "issue_comment" }],
  ])("%s → pr.poke", (event, payload, want) => {
    expect(gh.parseWebhook(event, payload)).toEqual({ type: "pr.poke", repo: "o/r", ...want });
  });

  it("ignores what doesn't touch a PR's checks or conversation", () => {
    expect(gh.parseWebhook("check_run", { action: "created", repository: repo, check_run: {} })).toBeNull();
    expect(gh.parseWebhook("issue_comment", { action: "created", repository: repo, issue: { number: 3 } })).toBeNull();
    expect(gh.parseWebhook("pull_request", { action: "labeled", repository: repo, pull_request: { number: 7 } })).toBeNull();
  });
});
