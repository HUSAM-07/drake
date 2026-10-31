// TEST: the pipeline-v2 e2e suite (06 §7), run by scripts/e2e.mjs with E2E_ONLY=pipeline-v2.
// One task end to end against the fakes: spec (fake Claude on a local runner) → council (scripted
// OpenRouter reviewer: a blocker, a revision, then clean) → approve → prepare → build (with the
// MCP task tools) → verify → the PR step → AI review (a blocker posted inline, a fix turn, round 2
// clean) → guide → CI fails (a check run webhook) → CI fix → CI green → merge from the app →
// deploy (managed) → monitor → settled, worktree removed.
import { existsSync, mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

export async function pipelineV2Checks({ api, ok, until, sleep, BASE, FAKE, email, token }) {
  console.log("pipeline v2");
  const secret = process.env.E2E_GITHUB_WEBHOOK_SECRET ?? "";
  const hook = (event, payload, delivery) => fetch(`${FAKE}/github/__hook`, { method: "POST", body: JSON.stringify({ event, payload, delivery, hookUrl: `${BASE}/hooks/github`, secret }) }).then((r) => r.json());
  const fake = async (path, body) => (await fetch(`${FAKE}/github${path}`, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) })).json();
  const snap = async (id) => (await api("GET", `/api/coding/v2/tasks/${id}`)).json;
  const stageIs = (id, stage, label, timeout = 60000) =>
    until(async () => {
      const s = await snap(id);
      if (s.task?.stage === "failed" && stage !== "failed") throw new Error(`task failed in ${s.task.failedStage}: ${s.task.error}`);
      return s.task?.stage === stage ? s : null;
    }, label, timeout).catch(async (err) => {
      const s = await snap(id);
      console.log(`task ${id}: ${s.task?.stage} (${s.task?.waiting ?? ""}); last events ${s.events.slice(-12).map((e) => e.type).join(", ")}; outbox ${JSON.stringify(s.outbox)}`);
      throw err;
    });
  const command = (id, body) => api("POST", `/api/coding/v2/tasks/${id}/commands`, { ...body, commandId: `e2e${Date.now()}${Math.random().toString(36).slice(2, 8)}` });

  // ------------------------------------------------ setup: GitHub install, Pro, an OpenRouter reviewer, roles
  ok((await hook("installation", { action: "deleted" })).delivered === 200, "v2: a fresh install of the GitHub App");
  const inst = await api("POST", "/api/github/install");
  const state = new URL(inst.json.url).searchParams.get("state");
  const code = (await (await fetch(`${FAKE}/github/__oauth-code`, { method: "POST", body: JSON.stringify({ installations: [777] }) })).json()).code;
  await fetch(`${BASE}/api/github/callback?installation_id=777&setup_action=install&code=${code}&state=${encodeURIComponent(state)}`, { redirect: "manual" });
  await fetch(`${BASE}/internal/plan`, { method: "POST", headers: { "content-type": "application/json", "x-shipwith-internal": process.env.E2E_INTERNAL_SECRET ?? "" }, body: JSON.stringify({ email, plan: "pro" }) });
  const con = await api("POST", "/api/connections", { driver: "openrouter", label: "OpenRouter", config: { apiKey: "sk-or-v1-e2e-pipeline-0001" } });
  ok(con.status === 201, "v2: an OpenRouter connection for the reviewers");
  const reviewer = con.json.connection?.id;
  for (const [role, chain] of [
    ["spec.reviewers", [{ connectionId: reviewer, model: "openai/gpt-5.5" }]],
    ["code.reviewers", [{ connectionId: reviewer, model: "openai/gpt-5.5" }]],
    ["fast", [{ connectionId: reviewer, model: "anthropic/claude-haiku-4.5" }]],
    // Writer and builder: the project's own agent (Claude Code on the runner).
    ["spec.writer", []],
    ["code.builder", []],
  ]) {
    await api("PUT", `/api/roles/${role}`, { chain });
  }
  const project = (await api("POST", "/api/projects", { name: "Todo v2" })).json;
  const cfg = await api("PUT", `/api/projects/${project.id}/coding`, { repo: "acme/todo", agent: { driver: "claude-code", host: "local" }, deploy: { kind: "shipwith-cloudflare" } });
  ok(cfg.status === 200, "v2: the project builds acme/todo with Claude Code on a runner and hosted deploys");
  const pipe = await api("PUT", `/api/projects/${project.id}/pipeline`, { pipeline: "v2", config: { checks: [{ name: "feature", command: "test -f FEATURE.md" }], monitorWindowMin: 0 } });
  ok(pipe.json.pipeline === "v2" && pipe.json.autonomy.merge === "human", "v2: the project opts into pipeline v2; humans merge by default");

  // ------------------------------------------------ a runner with the fake agents
  const fakeAgents = new URL("./fake-agents", import.meta.url).pathname;
  const cli = new URL("../apps/cli/dist/index.js", import.meta.url).pathname;
  const home = mkdtempSync(join(tmpdir(), "shipwith-runner-v2-"));
  mkdirSync(join(home, "bin"));
  symlinkSync(process.execPath, join(home, "bin", "node"));
  const runner = spawn(process.execPath, [cli, "runner", "--name", "e2e-v2"], {
    env: { ...process.env, PATH: `${fakeAgents}:${join(home, "bin")}:/usr/bin:/bin:/usr/sbin:/sbin`, SHIPWITH_URL: BASE, SHIPWITH_TOKEN: token, SHIPWITH_CONFIG: join(home, "config.json"), SHIPWITH_RUNNER_ROOT: join(home, "work") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  runner.stdout.on("data", (d) => (log += d));
  runner.stderr.on("data", (d) => (log += d));
  try {
    await until(async () => (await api("GET", "/api/runners")).json.find((r) => r.connected && r.name === "e2e-v2"), "v2 runner connects", 20000);

    // ------------------------------------------------ spec and council
    const created = await api("POST", `/api/projects/${project.id}/specs`, { title: "Add dark mode", body: "A toggle in the header." });
    const id = created.json.id;
    ok(created.status === 200 && created.json.pipeline === "v2", "v2: a new spec task runs on pipeline v2");
    let s = await stageIs(id, "spec_approval", "council done", 90000);
    const t = s.task;
    ok(t.council.round === 2 && t.council.clean && t.council.reviewers[0]?.vendor === "openai", "the council (an OpenAI reviewer for a Claude writer) found a blocker, the writer revised, round 2 was clean");
    ok(t.findings.some((f) => f.kind === "spec" && f.id === "S1" && f.status === "fixed" && f.fixedIn === 2 && f.raisedBy.length === 1), "the blocker is recorded as fixed in v2, attributed to its reviewer");
    ok(/\(revised\)/.test(t.spec) && /Reviewer asked:/.test(t.spec), "the writer's revision answered the finding");
    const turns = s.events.filter((e) => e.type === "turn.queued").map((e) => e.data.turn.purpose);
    ok(turns.join() === "draft,revise", "the writer ran twice: draft and revise (reviews ran on the server)");

    // ------------------------------------------------ approve → prepare → build → verify → PR
    const a = await command(id, { type: "spec.approve" });
    ok(a.json.receipt?.status === "applied", "approving the spec is a command with a receipt");
    // The review may already be done by the time we look: wait for the PR, not for a stage.
    s = await until(async () => {
      const x = await snap(id);
      if (x.task?.stage === "failed") throw new Error(`task failed in ${x.task.failedStage}: ${x.task.error}`);
      return x.task?.pr ? x : null;
    }, "PR opened", 120000);
    const gh0 = await fake("/__state");
    const pr = gh0.pulls.find((p) => p.number === s.task.pr?.number);
    ok(pr && pr.head === s.task.config.branch && pr.title === "Add a dark mode toggle" && /fake PR writer/.test(pr.body), "the PR step opened one PR, its text from the fast role");
    ok(s.task.checks.length === 1 && s.task.checks[0].exitCode === 0, "verify ran the project's check on the runner");
    ok(s.task.acceptance.length === 1 && s.task.acceptance[0].done, "the builder reported acceptance through the MCP task tools");
    const feature = (await fake(`/__show/${encodeURIComponent(s.task.config.branch)}/FEATURE.md`)).content;
    ok(/Dark mode/.test(feature ?? ""), "the build turn's commit is on the branch");

    // ------------------------------------------------ AI review: blocker inline → fix → round 2 clean → guide
    s = await stageIs(id, "human_review", "AI review done", 120000);
    // Each round's review is posted by an outbox effect, which can land just after the stage moves on.
    const reviews = await until(async () => {
      const r = (await fake("/__state")).reviews.filter((x) => x.number === pr.number);
      return r.length >= 2 ? r : null;
    }, "both rounds' reviews posted", 30000).catch(async () => (await fake("/__state")).reviews.filter((x) => x.number === pr.number));
    if (process.env.E2E_DEBUG) console.log(JSON.stringify(reviews, null, 1).slice(0, 4000));
    ok(reviews.length >= 2 && reviews[0].event === "COMMENT" && reviews[0].comments.some((c) => c.path === "index.html" && /The choice isn't saved/.test(c.body)), "round 1 posted a GitHub review with the blocker inline (as a COMMENT: GitHub refuses REQUEST_CHANGES on the app's own PR)");
    ok(reviews.every((r) => /<!-- shipwith:review /.test(r.body)) && new Set(reviews.map((r) => r.body.match(/shipwith:review \S+ (\S+)/)?.[1])).size === reviews.length, "each round's review is keyed and posted once");
    ok(s.task.review.round === 2 && s.task.review.clean && s.task.findings.some((f) => f.id === "C1" && f.status === "fixed"), "a fix turn addressed it and round 2 closed it");
    ok(/Changes from review applied/.test((await fake(`/__show/${encodeURIComponent(s.task.config.branch)}/FEATURE.md`)).content ?? ""), "the review fix was committed");
    s = await until(async () => ((await snap(id)).task.review.guide ? snap(id) : null), "review guide", 30000);
    ok(s.task.review.guide.stops[0]?.file === "index.html" && s.task.review.guide.stops.length >= 2, "the review guide places every changed file");
    ok((await fake("/__state")).comments.some((c) => c.number === pr.number && /Review guide from shipwith/.test(c.body)), "the guide is on the PR as a collapsed comment");
    const blocked = await command(id, { type: "merge.request" });
    ok(blocked.status === 409 && blocked.json.error === "gate" && /CI/.test(blocked.json.detail), "merging waits for CI, and says so");

    // ------------------------------------------------ CI fails → fix → green
    const head1 = s.task.pr.headSha;
    await fake("/__checks", { sha: head1, runs: [{ name: "ci", conclusion: "failure", log: "Run pnpm test\nFAIL dark.test.ts\nExpected dark to be saved" }] });
    await hook("check_run", { action: "completed", check_run: { head_sha: head1, pull_requests: [{ number: pr.number }] } });
    s = await until(async () => {
      const x = await snap(id);
      return x.task.turns.some((t) => t.purpose === "fix" && t.reason === "ci") ? x : null;
    }, "CI fix turn", 30000);
    // From the event, not task.fixDetail: a fast fix turn's fix.done clears that before this poll can land.
    const ciFix = s.events.filter((e) => e.type === "fix.started" && e.data.reason === "ci").at(-1);
    ok(/FAIL dark\.test\.ts/.test(ciFix?.data.detail ?? ""), "a failed check run starts a CI fix with its log tail");
    s = await until(async () => {
      const x = await snap(id);
      return x.task.stage === "human_review" && x.task.pr.headSha !== head1 && !x.task.activeTurn ? x : null;
    }, "CI fix pushed", 90000);
    const head2 = s.task.pr.headSha;
    ok(/CI fix applied/.test((await fake(`/__show/${encodeURIComponent(s.task.config.branch)}/FEATURE.md`)).content ?? ""), "the CI fix is a new commit on the PR");
    await fake("/__checks", { sha: head2, runs: [{ name: "ci", conclusion: "success" }] });
    await hook("check_run", { action: "completed", check_run: { head_sha: head2, pull_requests: [{ number: pr.number }] } });
    s = await until(async () => ((await snap(id)).task.ciGreen ? snap(id) : null), "CI green", 30000);
    ok(s.task.ci[0]?.status === "success", "the watch reads the green check for the new head");

    // ------------------------------------------------ merge → deploy → monitor → settled
    const merge = await command(id, { type: "merge.request" });
    ok(merge.json.receipt?.status === "applied", "a person merges from the app");
    s = await stageIs(id, "settled", "settled", 120000);
    const gh2 = await fake("/__state");
    ok(gh2.pulls.find((p) => p.number === pr.number)?.merged && gh2.main === head2, "GitHub merged the PR at the reviewed head");
    ok(/^https:\/\/todo(-\d+)?\.apps\.test$/.test(s.task.deployUrl ?? "") && s.task.monitor?.probes >= 1 && !s.task.monitor.regressed, "it deployed to production and the monitor's probe passed");
    const worktree = join(home, "work", "worktrees", id);
    await until(async () => !existsSync(worktree), "worktree removed", 30000);
    ok(!existsSync(worktree), "settling removed the task's worktree on the runner");
    const row = (await api("GET", `/api/projects/${project.id}/coding`)).json.tasks.find((x) => x.id === id);
    ok(row?.v2Stage === "settled" && row.stage === "deployed", "the project's task list mirrors the settled task");
    ok(s.events.filter((e) => e.type === "effect.failed").length === 0, "no effect gave up along the way");

    // Local only (E2E_KEEP=1 with a long E2E_SUITE_TIMEOUT_MS): leave a second task waiting in
    // review and everything running, to look at the task page in a browser.
    if (process.env.E2E_KEEP) {
      const second = (await api("POST", `/api/projects/${project.id}/specs`, { title: "Remember the theme", body: "Keep the dark mode choice across reloads." })).json;
      await stageIs(second.id, "spec_approval", "second council", 90000);
      await command(second.id, { type: "spec.approve" });
      const r = await stageIs(second.id, "human_review", "second review", 180000);
      await fake("/__checks", { sha: r.task.pr.headSha, runs: [{ name: "ci", status: "in_progress" }, { name: "lint", conclusion: "success" }] });
      await hook("check_run", { action: "completed", check_run: { head_sha: r.task.pr.headSha, pull_requests: [{ number: r.task.pr.number }] } });
      console.log(`\nE2E_KEEP: sign in at ${BASE} as ${email} (password "correct horse battery"); task page /app/project/${project.id}/task/${second.id} (settled one: ${id}). Ctrl-C to stop.`);
      await new Promise(() => {});
    }
  } catch (err) {
    console.log(`runner log:\n${log.split("\n").slice(-40).join("\n")}`);
    throw err;
  } finally {
    runner.kill();
  }
  await sleep(100);
}
