import { describe, expect, it } from "vitest";
import { formatElapsed, isRunActive, runLine } from "../src/run-status";

describe("run line", () => {
  it("shows while a run is queued, running or waiting on you, and hides once it ends", () => {
    for (const status of ["queued", "running", "waiting_approval"] as const) expect(runLine({ status }, null, "idle").visible).toBe(true);
    for (const status of ["completed", "failed", "cancelled", "skipped"] as const) expect(runLine({ status }, null, "idle").visible).toBe(false);
    expect(runLine(undefined, null, "idle").visible).toBe(false);
  });

  it("shows when the agent says it's working before its run has loaded", () => {
    expect(runLine(undefined, null, "working")).toEqual({ visible: true, waiting: false, label: "Thinking" });
  });

  it("a finished run with an idle agent stays hidden, even with a stale activity", () => {
    expect(runLine({ status: "completed" }, { step: "tool", detail: "shell" }, "idle").visible).toBe(false);
  });

  it("says what the agent is doing now", () => {
    const run = { status: "running" as const };
    expect(runLine(run, null, "working").label).toBe("Thinking");
    expect(runLine(run, { step: "tool", detail: "shell" }, "working").label).toBe("Using shell");
    expect(runLine(run, { step: "tool", detail: "  " }, "working").label).toBe("Using a tool");
    expect(runLine(run, { step: "tool" }, "working").label).toBe("Using a tool");
    expect(runLine(run, { step: "reviewing", detail: "shell" }, "working").label).toBe("Auto Review is checking shell");
    expect(runLine(run, { step: "reviewing" }, "working").label).toBe("Auto Review is checking");
    expect(runLine(run, { step: "subagent" }, "working").label).toBe("A sub-agent is working");
    expect(runLine(run, { step: "compacted" }, "working").label).toBe("Tidying up its memory");
    expect(runLine(run, { step: "something-new" }, "working").label).toBe("Thinking");
  });

  it("a queued run says it's starting", () => {
    expect(runLine({ status: "queued" }, null, "working").label).toBe("Starting");
  });

  it("waiting on an approval is still and says so, whatever the last activity was", () => {
    expect(runLine({ status: "waiting_approval" }, { step: "tool", detail: "shell" }, "waiting")).toEqual({ visible: true, waiting: true, label: "Waiting for your approval" });
  });

  it("isRunActive matches the statuses that keep the line up", () => {
    expect(isRunActive({ status: "running" })).toBe(true);
    expect(isRunActive({ status: "completed" })).toBe(false);
    expect(isRunActive(null)).toBe(false);
  });
});

describe("formatElapsed", () => {
  const t0 = 1_000_000;
  it("seconds, minutes and hours", () => {
    expect(formatElapsed(t0, t0)).toBe("0s");
    expect(formatElapsed(t0, t0 + 21_400)).toBe("21s");
    expect(formatElapsed(t0, t0 + 59_400)).toBe("59s");
    expect(formatElapsed(t0, t0 + 60_000)).toBe("1m 00s");
    expect(formatElapsed(t0, t0 + 245_000)).toBe("4m 05s");
    expect(formatElapsed(t0, t0 + 3_599_000)).toBe("59m 59s");
    expect(formatElapsed(t0, t0 + 3_720_000)).toBe("1h 02m");
  });
  it("never goes negative when the server's clock is ahead", () => {
    expect(formatElapsed(t0 + 5000, t0)).toBe("0s");
  });
});
