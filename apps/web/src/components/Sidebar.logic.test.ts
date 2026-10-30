import { describe, expect, it } from "vitest";
import { botSummary, project } from "../../test/fixtures";
import { sidebarSections } from "./Sidebar.logic";

const ids = (bots: { id: string }[]) => bots.map((b) => b.id);
const now = 1_000_000;

const bots = [
  botSummary({ id: "pinned", pinned: true, projectId: "web" }),
  botSummary({ id: "web-old", projectId: "web", lastMessage: { text: "", at: now - 5000 } }),
  botSummary({ id: "web-new", projectId: "web", lastMessage: { text: "", at: now } }),
  botSummary({ id: "orphan", projectId: "deleted-project" }),
  botSummary({ id: "loose", lastMessage: { text: "", at: now - 1 } }),
  botSummary({ id: "asks", attention: 1, lastMessage: { text: "", at: now - 9000 } }),
  botSummary({ id: "archived", hidden: true }),
  botSummary({ id: "busy", status: "working", unread: 2 }),
];

describe("sidebarSections", () => {
  const s = sidebarSections(bots, [project("web"), project("empty")], "", "all");

  it("pinned agents stay pinned, whatever their project", () => {
    expect(ids(s.pinned)).toEqual(["pinned"]);
  });

  it("groups unpinned agents under their project, newest activity first, keeping empty projects", () => {
    expect(ids(s.byProject.get("web")!)).toEqual(["web-new", "web-old"]);
    expect(s.byProject.get("empty")).toEqual([]);
    expect([...s.byProject.keys()]).toEqual(["web", "empty"]);
  });

  it("agents whose project is gone fall back to the loose list; ones that need you come first", () => {
    expect(ids(s.loose)[0]).toBe("asks");
    expect(ids(s.loose)).toEqual(expect.arrayContaining(["orphan", "loose", "busy"]));
    expect(ids(s.loose)).not.toContain("archived");
  });

  it("counts every filter over all agents, and lists nothing extra for 'all'", () => {
    expect(s.counts).toEqual({ all: 7, "needs-you": 1, unread: 2, working: 1, archived: 1 });
    expect(s.filtered).toEqual([]);
  });

  it("a filter lists its matches; archived agents only show under Archived", () => {
    expect(ids(sidebarSections(bots, [], "", "archived").filtered)).toEqual(["archived"]);
    expect(ids(sidebarSections(bots, [], "", "unread").filtered).sort()).toEqual(["asks", "busy"]);
  });

  it("a search narrows every section but not the counts", () => {
    const q = sidebarSections(bots, [project("web")], "web", "all");
    expect(ids(q.byProject.get("web")!)).toEqual(["web-new", "web-old"]);
    expect(q.pinned).toEqual([]);
    expect(q.loose).toEqual([]);
    expect(q.counts.all).toBe(7);
  });
});
