// The steering card in real Chromium: the store loads the bot's run and queued notes through the
// REST client (from the fake API), and the buttons send what the server expects.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { botSummary, run } from "../../../test/fixtures";
import { fakeApi, type FakeApi } from "../../../test/fakeApi";
import { actions } from "../../lib/store";
import { RunStatus } from "./RunStatus";

const bot = botSummary({ id: "bot_duck", name: "Duck", status: "working" });
let server: FakeApi;
let notes: { id: string; entryId: null; text: string; receivedAt: number }[];

beforeEach(() => {
  notes = [
    { id: "evt_1", entryId: null, text: "Use the staging database", receivedAt: Date.now() },
    { id: "evt_2", entryId: null, text: "And keep the old route", receivedAt: Date.now() },
  ];
  server = fakeApi().install();
  server.get("/api/bots/:id/runs", [run({ id: "run_1", botId: bot.id, status: "running", steps: 3, startedAt: Date.now() - 65_000 })]);
  server.get("/api/bots/:id/inbox", () => notes);
  server.delete("/api/bots/:id/inbox/:eventId", (req) => {
    notes = notes.filter((n) => n.id !== req.params.eventId);
    return { ok: true };
  });
  server.post("/api/bots/:id/runs/:runId/cancel", (req) => run({ id: req.params.runId, botId: bot.id, status: "cancelled" }));
});
afterEach(() => vi.restoreAllMocks());

it("shows the step, the time and the queued notes, and takes a note back", async () => {
  await actions.loadLatestRun(bot.id);
  const screen = await render(<RunStatus bot={bot} />);

  await expect.element(screen.getByRole("region", { name: "Duck is working" })).toBeInTheDocument();
  await expect.element(screen.getByText("Thinking")).toBeInTheDocument();
  await expect.element(screen.getByText(/^Step 3 · 1m 0\ds$/)).toBeInTheDocument();
  await expect.element(screen.getByText("Use the staging database")).toBeInTheDocument();
  await expect.element(screen.getByText("And keep the old route")).toBeInTheDocument();

  const retracted = server.next("DELETE", "/api/bots/:id/inbox/:eventId");
  await screen.getByRole("button", { name: "Take back this note" }).first().click();
  expect((await retracted).params).toEqual({ id: bot.id, eventId: "evt_1" });
  await expect.element(screen.getByText("Use the staging database")).not.toBeInTheDocument();
  await expect.element(screen.getByText("And keep the old route")).toBeInTheDocument();

  const cancelled = server.next("POST", "/api/bots/:id/runs/:runId/cancel");
  await screen.getByRole("button", { name: /Now/ }).click();
  expect((await cancelled).params).toEqual({ id: bot.id, runId: "run_1" });
  expect(server.unhandled).toEqual([]);
});
