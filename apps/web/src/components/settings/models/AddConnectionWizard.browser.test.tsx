// The add-connection wizard in real Chromium against the fake server: find a provider, add its
// key (a rejected key keeps you on the step with the provider's reason), land on Check with a
// summary, and turn on "Use it for…", which writes the role.
import type { RoleId } from "@shipwith/core";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { connectionView } from "../../../../test/fixtures";
import { fakeApi, reply, type FakeApi } from "../../../../test/fakeApi";
import type { EffectiveRole } from "../../../lib/api";
import { connectionsStore } from "../../../lib/connections";
import { AddConnectionWizard } from "./AddConnectionWizard";

const ROLE_IDS: RoleId[] = ["spec.writer", "spec.reviewers", "code.builder", "code.reviewers", "chat", "fast", "background"];
const role = (id: RoleId, chain: EffectiveRole["chain"] = []): EffectiveRole => ({ role: id, chain, policy: { onUsageLimit: "failover", maxWaitMin: 60 }, source: chain.length ? "account" : "default", links: chain.map((link, index) => ({ index, link, skip: null })) });

let server: FakeApi;
beforeEach(() => {
  server = fakeApi().install();
  server.get("/api/connections", { connections: [] });
  server.get("/api/runners", []);
  server.get("/api/roles", { roles: ROLE_IDS.map((r) => role(r)) });
  server.get("/api/connections/:id/models", {
    models: [
      { id: "claude-opus-5-5", label: "Opus 5.5", vendor: "anthropic", tier: "frontier" },
      { id: "claude-sonnet-5-5", label: "Sonnet 5.5", vendor: "anthropic", tier: "strong" },
    ],
  });
  server.put("/api/roles/:role", (req) => ({ role: role(req.params.role as RoleId, (req.body as { chain: EffectiveRole["chain"] }).chain) }));
});
afterEach(() => vi.restoreAllMocks());

it("adds a key from the keyboard, keeps a rejected one on the step, and fills a role", async () => {
  const go = vi.fn();
  const made = connectionView({ id: "con_anthropic", driver: "anthropic", driverId: "anthropic", label: "Anthropic · personal", public: { last4: "9f2a" }, status: { checkedAt: 0, installed: null, version: null, auth: "authenticated", models: 23 } });
  let attempts = 0;
  server.post("/api/connections", () => (++attempts === 1 ? reply(400, { error: "invalid_key", detail: "Anthropic didn't accept that key." }) : reply(201, { connection: made })));

  const screen = await render(
    <MemoryRouter>
      <AddConnectionWizard go={go} />
    </MemoryRouter>,
  );

  // Source: search, then pick with the keyboard.
  await screen.getByRole("textbox", { name: "Find a provider" }).click();
  await userEvent.keyboard("anthropic");
  await expect.element(screen.getByRole("button", { name: /^Claude/ })).toBeInTheDocument();
  await userEvent.keyboard("{Tab}{Tab}{Enter}");

  // Account: the label is prefilled, the key field has focus.
  await expect.element(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Anthropic · personal");
  await expect.element(screen.getByLabelText("API key", { exact: true })).toHaveFocus();
  await userEvent.keyboard("sk-ant-wrong{Enter}");
  await expect.element(screen.getByRole("alert")).toHaveTextContent("Anthropic didn't accept that key.");
  await expect.element(screen.getByLabelText("API key", { exact: true })).toBeInTheDocument();

  const created = server.next("POST", "/api/connections");
  await screen.getByLabelText("API key", { exact: true }).fill("sk-ant-right");
  await userEvent.keyboard("{Enter}");
  expect((await created).body).toEqual({ driver: "anthropic", flavor: null, label: "Anthropic · personal", color: null, config: { apiKey: "sk-ant-right" } });

  // Check: a summary, then "Use it for… Building" writes the builder role with this connection first.
  await expect.element(screen.getByText("Connected · 23 models.")).toBeInTheDocument();
  const put = server.next("PUT", "/api/roles/:role");
  await screen.getByRole("switch", { name: "Use Anthropic · personal for building" }).click();
  const req = await put;
  expect(req.params.role).toBe("code.builder");
  expect(req.body).toEqual({ chain: [{ connectionId: "con_anthropic", model: "claude-sonnet-5-5" }], policy: { onUsageLimit: "failover", maxWaitMin: 60 } });
  await expect.element(screen.getByRole("switch", { name: "Use Anthropic · personal for building" })).toBeChecked();

  await screen.getByRole("button", { name: "Done" }).click();
  expect(go).toHaveBeenCalledWith("/app/settings/models/con_anthropic");
  expect(server.unhandled).toEqual([]);
});

it("asks where a subscription runs, and says when this server can't connect it yet", async () => {
  server.get("/api/runners", [{ id: "run_mac", name: "MacBook Pro", platform: "darwin", drivers: [], connected: true, lastSeen: 0 }]);
  server.post("/api/connections", reply(400, { error: "unknown_driver", detail: 'This server doesn\'t support "cursor".' }));
  // The connections and runners are shared app state: load this test's.
  await connectionsStore.refresh();
  const screen = await render(
    <MemoryRouter>
      <AddConnectionWizard go={() => {}} initialSource="cursor" />
    </MemoryRouter>,
  );
  await expect.element(screen.getByRole("radio", { name: /MacBook Pro/ })).toHaveAttribute("aria-checked", "true");
  const posted = server.next("POST", "/api/connections");
  await screen.getByRole("button", { name: "Continue" }).click();
  expect((await posted).body).toMatchObject({ driver: "cursor", host: "runner:run_mac" });
  await expect.element(screen.getByRole("alert")).toHaveTextContent("This version of shipwith can't connect Cursor yet.");
});
