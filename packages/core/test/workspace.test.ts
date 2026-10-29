import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../src/context";
import { executeTool } from "../src/harness/execute";
import { parseGeneration, restoreReason } from "../src/workspace";
import { bot, FakeComputer, MemoryStore, runtime } from "./fixtures";

describe("restoring /workspace on start", () => {
  it("restores a fresh disk once a backup exists", () => {
    expect(restoreReason(null, 3)).toBe("missing");
  });

  it("restores a disk behind the last backup (a stale snapshot, a restart we weren't told about)", () => {
    expect(restoreReason(2, 3)).toBe("stale");
  });

  it("keeps a disk that's current, or ahead after a failed backup", () => {
    expect(restoreReason(3, 3)).toBeNull();
    expect(restoreReason(4, 3)).toBeNull();
  });

  it("does nothing before the first backup", () => {
    expect(restoreReason(null, 0)).toBeNull();
  });

  it("reads the generation file, treating junk as missing", () => {
    expect(parseGeneration("7\n")).toBe(7);
    expect(parseGeneration("")).toBeNull();
    expect(parseGeneration("abc")).toBeNull();
    expect(parseGeneration(null)).toBeNull();
  });
});

class NoticeComputer extends FakeComputer {
  pending: string | null = "The computer restarted and /workspace was restored.";
  async notices() {
    const n = this.pending;
    this.pending = null;
    return n;
  }
}

describe("computer notices", () => {
  it("lead the next computer tool's result, once", async () => {
    const computer = new NoticeComputer();
    const rt = runtime(new MemoryStore(), computer);
    const first = await executeTool("shell", { command: "ls" }, rt, []);
    expect(first.output.startsWith("<computer_notice>\nThe computer restarted")).toBe(true);
    expect(first.output).toContain("ran: ls");
    const second = await executeTool("shell", { command: "ls" }, rt, []);
    expect(second.output).not.toContain("computer_notice");
  });

  it("reach the agent even when the call failed (a file the restore took away)", async () => {
    const rt = runtime(new MemoryStore(), new NoticeComputer());
    const out = await executeTool("read_file", { path: "app.js" }, rt, []);
    expect(out.ok).toBe(false);
    expect(out.output).toContain("<computer_notice>");
    expect(out.output).toContain("ENOENT /workspace/app.js");
  });

  it("aren't asked for by tools that don't touch the computer", async () => {
    const computer = new NoticeComputer();
    await executeTool("send_to_user", { text: "hi" }, runtime(new MemoryStore(), computer), []);
    expect(computer.pending).not.toBeNull();
  });
});

describe("where the agent keeps its work", () => {
  it("is told only /workspace survives, to keep projects in git, and to check before saying files are safe", () => {
    const prompt = buildSystemPrompt({ bot, coreMemory: [], skills: [], team: [] } as unknown as Parameters<typeof buildSystemPrompt>[0]);
    expect(prompt).toContain("only /workspace persists");
    expect(prompt).toContain("/workspace/<project>, as a git repository");
    expect(prompt).toContain("Never tell the user files are safe");
    expect(prompt).toContain("<computer_notice>");
  });
});
