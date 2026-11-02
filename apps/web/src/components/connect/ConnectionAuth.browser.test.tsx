// The shared sign-in flow against the fake server: a key form from the server's credentials
// interaction, a rejected key that keeps you in place with the provider's reason, then success.
// And a terminal sign-in on a runner: the command to run, and Cancel.
import type { AuthFlow } from "@shipwith/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { connectionView } from "../../../test/fixtures";
import { fakeApi, type FakeApi } from "../../../test/fakeApi";
import { ConnectionAuth } from "./ConnectionAuth";

const flow = (over: Partial<AuthFlow>): AuthFlow => ({ id: "flow_1", connectionId: "con_1", phase: "waiting", expiresAt: Date.now() + 300_000, ...over });
const fields = [{ id: "apiKey", label: "API key", secret: true, placeholder: "gsk_…" }];

let server: FakeApi;
beforeEach(() => {
  server = fakeApi().install();
  server.get("/api/connections", { connections: [] });
  server.get("/api/runners", []);
});
afterEach(() => vi.restoreAllMocks());

it("checks a key, keeps a rejected one in place, and says when it's connected", async () => {
  const conn = connectionView({ id: "con_1", driver: "openai-compatible", flavor: "groq", driverId: "openai-compatible:groq", label: "Groq", status: null });
  server.post("/api/connections/:id/auth", { flow: flow({ interaction: { kind: "credentials", fields } }) });
  server.post("/api/connections/:id/auth/:flow", (req) =>
    (req.body as { payload: { apiKey: string } }).payload.apiKey === "gsk_good"
      ? { flow: flow({ phase: "succeeded", message: "Connected: 12 models." }) }
      : { flow: flow({ interaction: { kind: "credentials", fields }, message: "Groq didn't accept that key." }) },
  );
  const onSucceeded = vi.fn();
  const screen = await render(<ConnectionAuth connection={conn} onSucceeded={onSucceeded} />);

  await expect.element(screen.getByText("Add your Groq key.")).toBeInTheDocument();
  await screen.getByRole("button", { name: "Add key" }).click();
  const key = screen.getByLabelText("API key", { exact: true });
  await expect.element(key).toHaveFocus();
  await expect.element(key).toHaveAttribute("type", "password");
  await screen.getByRole("button", { name: "Show API key" }).click();
  await expect.element(key).toHaveAttribute("type", "text");

  await key.fill("gsk_bad");
  await userEvent.keyboard("{Enter}");
  await expect.element(screen.getByRole("alert")).toHaveTextContent("Groq didn't accept that key.");

  const done = server.next("POST", "/api/connections/:id/auth/:flow");
  await key.fill("gsk_good");
  await screen.getByRole("button", { name: "Connect" }).click();
  expect((await done).body).toEqual({ action: "complete", payload: { apiKey: "gsk_good" } });
  await expect.element(screen.getByText("Connected: 12 models.")).toBeInTheDocument();
  await expect.element(screen.getByRole("button", { name: "Replace key" })).toBeInTheDocument();
  // onSucceeded runs in an effect after the success line paints, so wait for it.
  await vi.waitFor(() => expect(onSucceeded).toHaveBeenCalledOnce());
});

it("shows the vendor's login command for a runner, and cancels", async () => {
  const conn = connectionView({ id: "con_1", driver: "claude-code", driverId: "claude-code", family: "agent", host: "runner:*", label: "Claude · work", status: null });
  server.post("/api/connections/:id/auth", { flow: flow({ interaction: { kind: "terminal", command: "claude auth login", sessionId: "flow_1" } }) });
  // The live updates: nothing new to say yet.
  server.get("/api/connections/:id/auth/:flow/events", () => undefined);
  server.post("/api/connections/:id/auth/:flow", { flow: flow({ phase: "cancelled" }) });
  const screen = await render(<ConnectionAuth connection={conn} autoStart />);

  await expect.element(screen.getByText("Finish in the terminal below.")).toBeInTheDocument();
  await expect.element(screen.getByRole("button", { name: "Copy claude auth login" })).toBeInTheDocument();
  const cancelled = server.next("POST", "/api/connections/:id/auth/:flow");
  await screen.getByRole("button", { name: "Cancel" }).click();
  expect((await cancelled).body).toEqual({ action: "cancel" });
  await expect.element(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});
