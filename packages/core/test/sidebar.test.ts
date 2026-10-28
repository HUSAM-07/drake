import { describe, expect, it } from "vitest";
import { compareBots, matchesFilter, needsYou, orderBots, type SidebarFilter } from "../src/sidebar";

type B = Parameters<typeof needsYou>[0] & { id: string };
const bot = (id: string, over: Partial<B> = {}): B => ({
  id,
  name: id,
  handle: id,
  label: "",
  lastMessage: null,
  createdAt: 1000,
  hidden: false,
  status: "idle",
  unread: 0,
  attention: 0,
  ...over,
});
const ids = (list: { id: string }[]) => list.map((b) => b.id);

describe("sidebar order", () => {
  it("puts agents that need you first, then the latest activity", () => {
    const list = [
      bot("old", { lastMessage: { text: "hi", at: 100 } }),
      bot("new", { lastMessage: { text: "hi", at: 900 } }),
      bot("approval", { attention: 1, lastMessage: { text: "hi", at: 50 } }),
      bot("waiting", { status: "waiting", lastMessage: { text: "hi", at: 10 } }),
    ];
    expect(ids(orderBots(list, "all"))).toEqual(["approval", "waiting", "new", "old"]);
  });

  it("orders needs-you agents among themselves by latest activity", () => {
    const list = [bot("a", { attention: 2, lastMessage: { text: "", at: 1 } }), bot("b", { status: "waiting", lastMessage: { text: "", at: 5 } })];
    expect(ids(orderBots(list, "all"))).toEqual(["b", "a"]);
  });

  it("falls back to when an agent was made, and breaks ties by name", () => {
    const list = [bot("zed", { createdAt: 500 }), bot("amy", { createdAt: 500 }), bot("fresh", { createdAt: 800 }), bot("talked", { createdAt: 1, lastMessage: { text: "", at: 600 } })];
    expect(ids(orderBots(list, "all"))).toEqual(["fresh", "talked", "amy", "zed"]);
  });

  it("is stable: sorting twice gives the same order, and compare is antisymmetric", () => {
    const list = [bot("b"), bot("a"), bot("c", { unread: 3 })];
    const once = orderBots(list, "all");
    expect(ids(orderBots([...once].reverse(), "all"))).toEqual(ids(once));
    expect(Math.sign(compareBots(list[0], list[1]))).toBe(-Math.sign(compareBots(list[1], list[0])));
  });

  it("handles an empty list", () => {
    expect(orderBots([], "needs-you", "x")).toEqual([]);
  });
});

describe("sidebar filters", () => {
  const all = [
    bot("idle"),
    bot("unread", { unread: 2 }),
    bot("working", { status: "working" }),
    bot("approval", { attention: 1 }),
    bot("waiting", { status: "waiting" }),
    bot("archived", { hidden: true }),
    bot("archivedApproval", { hidden: true, attention: 1 }),
    bot("archivedUnread", { hidden: true, unread: 4 }),
    bot("archivedWorking", { hidden: true, status: "working" }),
  ];
  const pick = (f: SidebarFilter) => ids(all.filter((b) => matchesFilter(b, f))).sort();

  it("all: everything except archived", () => {
    expect(pick("all")).toEqual(["approval", "idle", "unread", "waiting", "working"]);
  });
  it("needs you: approvals and waiting, archived included (nothing that blocks on you is hidden)", () => {
    expect(pick("needs-you")).toEqual(["approval", "archivedApproval", "waiting"]);
  });
  it("unread: unread messages or approvals, not archived", () => {
    expect(pick("unread")).toEqual(["approval", "unread"]);
  });
  it("working: running agents, not archived", () => {
    expect(pick("working")).toEqual(["working"]);
  });
  it("archived: only archived", () => {
    expect(pick("archived")).toEqual(["archived", "archivedApproval", "archivedUnread", "archivedWorking"]);
  });
});

describe("sidebar search", () => {
  const list = [bot("scout", { name: "Scout", label: "Researcher" }), bot("ops", { name: "Ops", lastMessage: { text: "Deployed the API", at: 5 } }), bot("arch", { name: "Archie", hidden: true })];

  it("matches name, handle, label and last message, ignoring case and spaces", () => {
    expect(ids(orderBots(list, "all", "  RESEARCH "))).toEqual(["scout"]);
    expect(ids(orderBots(list, "all", "deployed"))).toEqual(["ops"]);
    expect(ids(orderBots(list, "all", "ops"))).toEqual(["ops"]);
  });
  it("searches within the filter: an archived match only shows under Archived", () => {
    expect(ids(orderBots(list, "all", "archie"))).toEqual([]);
    expect(ids(orderBots(list, "archived", "archie"))).toEqual(["arch"]);
  });
  it("a blank search shows the whole filter, in order (Scout was made after Ops last spoke)", () => {
    expect(ids(orderBots(list, "all", "   "))).toEqual(["scout", "ops"]);
  });
});
