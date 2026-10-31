// Gated: records real CLI sessions into test/fixtures/drivers/ (see ./record.ts). Never runs in CI.
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import type { DriverId } from "../../src";
import { record, RECORDINGS, writeFixture } from "./record";

const wanted = (process.env.RECORD ?? "").split(",").filter(Boolean) as DriverId[];
const only = (process.env.RECORD_SCENARIOS ?? "").split(",").filter(Boolean);
const ROOT = new URL("../fixtures/drivers/", import.meta.url);
const VERSION_OF: Record<string, string> = { "acp:gemini": "gemini --version", "acp:grok": "grok --version", "acp:goose": "goose --version", "acp:qwen": "qwen --version", opencode: "opencode --version", cursor: "cursor-agent --version" };

describe.runIf(wanted.length > 0)("record real agent sessions", () => {
  for (const driver of wanted) {
    for (const r of RECORDINGS(driver).filter((x) => !only.length || only.includes(x.scenario))) {
      it(`${r.scenario}/${driver}`, async () => {
        const version = execSync(VERSION_OF[driver], { encoding: "utf8" }).match(/\d+\.\d+(\.\d+)?/)?.[0] ?? "unknown";
        const { frames, statuses } = await record(r, version);
        console.log(`${r.scenario}/${driver}: ${statuses.join(", ")} -> ${await writeFixture(ROOT, r.scenario, driver, frames)}`);
        expect(statuses.length).toBe(r.inputs.length);
      }, 240_000);
    }
  }
});
