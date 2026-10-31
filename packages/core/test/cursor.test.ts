// Cursor's command line, from cursor.com/docs/cli/reference/parameters. Its stream-json turns are
// covered by the contract suite once a recording exists (cursor-agent isn't installed on the
// recording Mac yet, and we don't hand-write its frames).
import { describe, expect, it } from "vitest";
import { cursorArgs } from "../src";

describe("cursor args", () => {
  it("plan turns use Cursor's own plan mode; build turns --force unless declined", () => {
    expect(cursorArgs({ prompt: "spec it", mode: "plan" }, {}, null)).toEqual(["--print", "--output-format", "stream-json", "--trust", "--mode", "plan", "spec it"]);
    expect(cursorArgs({ prompt: "do it", mode: "build" }, { model: "auto" }, "chat_1")).toEqual(["--print", "--output-format", "stream-json", "--trust", "--force", "--resume", "chat_1", "--model", "auto", "do it"]);
    expect(cursorArgs({ prompt: "do it", mode: "build" }, { approvals: "decline" }, null)).not.toContain("--force");
  });
});
