// The v2 task page in real Chromium against the fake API: the header's primary action says why
// it's disabled, the tabs show the guide, findings, checks and diff, and the buttons send the
// commands the server expects (each with its own command id).
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { Model, TaskState } from "@shipwith/core";
import { connectionView, taskState } from "../../../../test/fixtures";
import { TooltipProvider } from "@/components/ui/tooltip";
import { fakeApi, type FakeApi } from "../../../../test/fakeApi";
import { TaskPage } from "./TaskPage";

const HEAD = "a".repeat(40);
const DIFF = 'diff --git a/index.html b/index.html\n--- a/index.html\n+++ b/index.html\n@@ -1,1 +1,2 @@\n <h1>Todo</h1>\n+<button id="dark">Dark</button>\n';

let server: FakeApi;
let task: TaskState;
// An api key: ready without a machine online (an agent connection would need a runner).
const claude = connectionView({ id: "con_claude", label: "Claude · work", driver: "anthropic", driverId: "anthropic" });
const model = (id: string, label: string): Model => ({ id, label, vendor: "anthropic", tier: "strong" });
const claudeModels = [model("opus", "Opus 5.5"), model("sonnet", "Sonnet 5.5")];

beforeEach(() => {
  task = taskState({
    stage: "human_review",
    spec: "# Spec: Add dark mode\n\n## Acceptance criteria\n- A toggle.",
    specVersion: 2,
    pr: { number: 7, url: "https://github.example/acme/todo/pull/7", headSha: HEAD },
    ci: [{ name: "ci", required: true, status: "pending", url: "https://ci/1" }],
    checks: [{ name: "test", command: "pnpm test", exitCode: 1, durationMs: 800, tail: "FAIL dark.test.ts" }],
    turns: [{ id: "t3", purpose: "build", attempt: 1, status: "completed", startedAt: 1, sha: HEAD, label: "Claude · work · opus", connectionId: "con_claude", model: "opus" }],
    findings: [{ kind: "code", id: "C1", severity: "major", file: "index.html", line: 2, title: "Toggle isn't saved", body: "Persist it.", confidence: "high", raisedBy: ["GPT-5.5"], round: 1, status: "open" }],
    review: { picked: true, round: 1, reviewers: [{ connectionId: "con_1", model: "gpt-5.5", label: "OpenRouter · gpt-5.5", vendor: "openai", family: "api" }], pending: [], okThisRound: 1, lastSha: HEAD, posted: [1], clean: true, guide: { sha: HEAD, summary: "Adds the toggle.", stops: [{ file: "index.html", startLine: 1, endLine: 2, why: "The button", attention: "product" }], notes: [] }, note: null },
    watch: { active: true, headSha: HEAD, failedReported: [], passedReported: false, watermark: 0, boundaryIds: [], conflicting: false, noChecksSince: null, noChecksReported: false, commentWakes: 0, failedReads: 0, pausedUntil: null, ciFixes: 0, lastReadAt: 1, fingerprint: null },
  });
  server = fakeApi().install();
  server.get("/api/connections", { connections: [claude] });
  server.get("/api/runners", []);
  server.get("/api/connections/con_claude/models", { models: claudeModels });
  server.get("/api/coding/v2/tasks/:id", () => ({ task, seq: 12, events: [{ seq: 11, type: "pr.linked", data: { number: 7, existing: false }, at: 1 }], reset: true, activity: [], outbox: [] }));
  server.get("/api/coding/v2/tasks/:id/diff", { source: "all", base: "main", head: HEAD, diff: DIFF, turns: [{ id: "t3", sha: HEAD, purpose: "build", summary: null }] });
  server.post("/api/coding/v2/tasks/:id/commands", (req) => ({ receipt: { commandId: `web:${(req.body as { commandId: string }).commandId}`, status: "applied", seq: 13 } }));
});
afterEach(() => vi.restoreAllMocks());

const page = () =>
  render(
    <MemoryRouter initialEntries={["/app/project/prj_1/task/task_1"]}>
      <Routes>
        <Route path="/app/project/:id/task/:taskId" element={<TaskPage />} />
      </Routes>
    </MemoryRouter>,
    { wrapper: TooltipProvider },
  );

it("opens on Review with the guide and findings; Merge waits for CI and says so", async () => {
  const screen = await page();
  await expect.element(screen.getByRole("heading", { name: "Add dark mode" })).toBeInTheDocument();
  await expect.element(screen.getByRole("button", { name: "Merge (squash)" })).toBeDisabled();
  await expect.element(screen.getByText("CI is still running: 1 of 1 checks")).toBeInTheDocument();
  await expect.element(screen.getByText("1. index.html:1-2")).toBeInTheDocument();
  await expect.element(screen.getByText("Toggle isn't saved")).toBeInTheDocument();
  await expect.element(screen.getByText("Opened PR #7")).toBeInTheDocument();

  const approve = server.next("POST", "/api/coding/v2/tasks/:id/commands");
  await screen.getByRole("button", { name: "Approve" }).click();
  const sent = (await approve).body as { type: string; commandId: string };
  expect(sent.type).toBe("pr.approve");
  expect(sent.commandId).toMatch(/^[0-9a-f]{32}$/);
  expect(server.unhandled).toEqual([]);
});

it("Checks opens the newest failure with its log; Changes shows the diff and sends line comments as feedback", async () => {
  const screen = await page();
  await screen.getByRole("tab", { name: /Checks/ }).click();
  await expect.element(screen.getByText("FAIL dark.test.ts")).toBeInTheDocument();

  await screen.getByRole("tab", { name: /Changes/ }).click();
  await expect.element(screen.getByRole("navigation", { name: "Changed files" }).getByText("index.html")).toBeInTheDocument();
  await screen.getByRole("button", { name: "Comment on a line" }).click();
  await screen.getByRole("textbox", { name: "Line" }).fill("2");
  await screen.getByRole("textbox", { name: "Comment" }).fill("Use the brand colour");
  await screen.getByRole("button", { name: "Add", exact: true }).click();
  await expect.element(screen.getByRole("list", { name: "Line comments" })).toHaveTextContent("index.html:2");
  const changes = server.next("POST", "/api/coding/v2/tasks/:id/commands");
  await screen.getByRole("button", { name: "Request changes" }).click();
  expect((await changes).body).toMatchObject({ type: "pr.request_changes", feedback: "- index.html:2: Use the brand colour" });
  expect(server.unhandled).toEqual([]);
});

it("a spec waiting for approval with an open question asks for the answer first", async () => {
  task = taskState({ stage: "spec_approval", spec: "# Spec", specVersion: 1, questions: [{ id: "Q1", question: "Follow the system theme?", why: "Product choice", options: ["Yes", "No"], source: "GPT-5.5" }] });
  const screen = await page();
  await expect.element(screen.getByRole("button", { name: "Answer 1 question" })).toBeInTheDocument();
  const answer = server.next("POST", "/api/coding/v2/tasks/:id/commands");
  await screen.getByRole("button", { name: "Yes", exact: true }).click();
  expect((await answer).body).toMatchObject({ type: "question.answer", questionId: "Q1", answer: "Yes" });
});

it("the builder picker shows what the role ran on and sends the person's pick for the next turns", async () => {
  const screen = await page();
  await expect.element(screen.getByText("· from your roles")).toBeInTheDocument();
  await screen.getByRole("button", { name: /^Model: Opus 5\.5 on Claude · work/ }).click();
  const pick = server.next("POST", "/api/coding/v2/tasks/:id/commands");
  await screen.getByRole("option", { name: /Sonnet 5\.5/ }).click();
  expect((await pick).body).toMatchObject({ type: "builder.set", builder: { connectionId: "con_claude", model: "sonnet" } });
  expect(server.unhandled).toEqual([]);
});
