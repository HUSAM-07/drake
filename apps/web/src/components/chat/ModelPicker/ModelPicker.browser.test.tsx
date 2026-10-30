// The model picker in real Chromium, driven from the keyboard the way the spec says it works:
// ↑↓ move over pickable rows (skipping disabled ones), ↵ picks, ⌘n picks the nth, ⇧↵ adds with
// multi-select, and a ★ puts a model under Favorites.
import type { Model, ModelSelection } from "@shipwith/core";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { connectionView } from "../../../../test/fixtures";
import { fakeApi, type FakeApi } from "../../../../test/fakeApi";
import { TooltipProvider } from "@/components/ui/tooltip";
import { actions } from "../../../lib/store";
import type { StatusView } from "../../../lib/connections.logic";
import { ModelPicker } from "./ModelPicker";
import type { PickerSource } from "./ModelPicker.logic";

const ok: StatusView = { kind: "ok", tone: "quiet", headline: "Connected", detail: "", action: null };
const m = (id: string, label: string, over: Partial<Model> = {}): Model => ({ id, label, vendor: "anthropic", tier: "strong", ...over });
const claude = connectionView({ id: "con_claude", label: "Claude · work", driver: "claude-code", driverId: "claude-code", family: "agent" });
const router = connectionView({ id: "con_or", label: "OpenRouter", family: "api" });
const claudeModels = [m("opus", "Opus 5.5", { tier: "frontier" }), m("haiku", "Haiku 5.5", { status: "update_required" }), m("sonnet", "Sonnet 5.5")];
const routerModels = [m("openai/gpt-5.6-sol", "GPT-5.6 Sol")];
const sources: PickerSource[] = [
  { conn: claude, status: ok, models: claudeModels },
  { conn: router, status: ok, models: routerModels },
];

let server: FakeApi;
beforeEach(() => {
  actions.setFavorites([]);
  server = fakeApi().install();
  server.get("/api/connections", { connections: [claude, router] });
  server.get("/api/runners", []);
  server.get("/api/connections/con_claude/models", { models: claudeModels });
  server.get("/api/connections/con_or/models", { models: routerModels });
});
afterEach(() => vi.restoreAllMocks());

function Harness({ multiple = false, onChange }: { multiple?: boolean; onChange: (v: ModelSelection[]) => void }) {
  const [value, setValue] = useState<ModelSelection[]>([{ connectionId: "con_claude", model: "opus" }]);
  return (
    <MemoryRouter>
      <TooltipProvider>
        <ModelPicker
          sources={sources}
          value={value}
          multiple={multiple}
          onChange={(v) => {
            setValue(v);
            onChange(v);
          }}
        />
      </TooltipProvider>
    </MemoryRouter>
  );
}

it("moves with the arrows past a disabled row and picks with Enter", async () => {
  const onChange = vi.fn();
  const screen = await render(<Harness onChange={onChange} />);
  await screen.getByRole("button", { name: /^Model: Opus 5\.5 on Claude · work/ }).click();
  const search = screen.getByRole("combobox", { name: "Search models" });
  await expect.element(search).toHaveFocus();
  await expect.element(screen.getByRole("option", { name: /Opus 5\.5/ })).toHaveAttribute("aria-selected", "true");

  await userEvent.keyboard("{ArrowDown}");
  await expect.element(search).toHaveAttribute("aria-activedescendant", "model-opt-0");
  // Haiku needs a CLI update: the cursor skips it.
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(search).toHaveAttribute("aria-activedescendant", "model-opt-2");
  await userEvent.keyboard("{Enter}");

  expect(onChange).toHaveBeenLastCalledWith([{ connectionId: "con_claude", model: "sonnet" }]);
  await expect.element(screen.getByRole("listbox")).not.toBeInTheDocument();
  await expect.element(screen.getByRole("button", { name: /^Model: Sonnet 5\.5/ })).toBeInTheDocument();
  expect(server.unhandled).toEqual([]);
});

it("searches across connections and picks the nth row with ⌘n", async () => {
  const onChange = vi.fn();
  const screen = await render(<Harness onChange={onChange} />);
  await screen.getByRole("button", { name: /^Model: / }).click();
  await userEvent.keyboard("s");
  // A search mixes connections: each row names its connection on a second line.
  await expect.element(screen.getByText("GPT-5.6 Sol")).toBeInTheDocument();
  await expect.element(screen.getByRole("option", { name: /GPT-5\.6 Sol\s*OpenRouter/ })).toBeInTheDocument();
  const sol = [...document.querySelectorAll('[role="option"]')].findIndex((el) => el.textContent?.includes("GPT-5.6 Sol"));
  await userEvent.keyboard(`{Control>}${sol + 1}{/Control}`);
  expect(onChange).toHaveBeenLastCalledWith([{ connectionId: "con_or", model: "openai/gpt-5.6-sol" }]);
});

it("adds a second model with Shift+Enter and stays open", async () => {
  const onChange = vi.fn();
  const screen = await render(<Harness multiple onChange={onChange} />);
  await screen.getByRole("button", { name: /^Model: / }).click();
  await screen.getByRole("button", { name: "OpenRouter" }).click();
  await screen.getByRole("combobox", { name: "Search models" }).click();
  await userEvent.keyboard("{ArrowDown}{Shift>}{Enter}{/Shift}");
  expect(onChange).toHaveBeenLastCalledWith([
    { connectionId: "con_claude", model: "opus" },
    { connectionId: "con_or", model: "openai/gpt-5.6-sol" },
  ]);
  await expect.element(screen.getByRole("listbox")).toBeInTheDocument();
  await expect.element(screen.getByRole("listbox")).toHaveAttribute("aria-multiselectable", "true");
});

it("stars a model into Favorites", async () => {
  const screen = await render(<Harness onChange={() => {}} />);
  await screen.getByRole("button", { name: /^Model: / }).click();
  await screen.getByRole("button", { name: "Star Sonnet 5.5" }).click();
  await expect.element(screen.getByRole("button", { name: "Favorites" })).toBeInTheDocument();
  await screen.getByRole("button", { name: "Favorites" }).click();
  await expect.element(screen.getByRole("option", { name: /Sonnet 5\.5\s*Claude · work/ })).toBeInTheDocument();
});
