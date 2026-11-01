// /download/mac: picking the DMG for an arch out of the merged update feed, and the redirect.
import { afterEach, describe, expect, it, vi } from "vitest";
import { DESKTOP_FEED, dmgFor, handleMacDownload } from "../src/downloads";

// The shape merge-manifests.mjs writes: arm64's files, then x64's.
const FEED = `version: 0.1.0
files:
  - url: shipwith-0.1.0-arm64.zip
    sha512: aaa
    size: 100
  - url: shipwith-0.1.0-arm64.dmg
    sha512: bbb
    size: 120
  - url: shipwith-0.1.0-x64.zip
    sha512: ccc
    size: 110
  - url: shipwith-0.1.0-x64.dmg
    sha512: ddd
    size: 130
path: shipwith-0.1.0-arm64.zip
sha512: aaa
releaseDate: '2026-11-01T04:00:00.000Z'
`;

describe("dmgFor", () => {
  it("finds each arch's DMG, not its zip", () => {
    expect(dmgFor(FEED, "arm64")).toBe("shipwith-0.1.0-arm64.dmg");
    expect(dmgFor(FEED, "x64")).toBe("shipwith-0.1.0-x64.dmg");
  });

  it("returns null when the feed has no DMG for the arch", () => {
    expect(dmgFor(FEED.replace("shipwith-0.1.0-x64.dmg", "shipwith-0.1.0-x64.pkg"), "x64")).toBeNull();
    expect(dmgFor("", "arm64")).toBeNull();
  });
});

describe("handleMacDownload", () => {
  afterEach(() => vi.unstubAllGlobals());
  const feed = (body: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

  it("redirects to the newest Apple silicon DMG by default, and Intel when asked", async () => {
    feed(FEED);
    const arm = await handleMacDownload(new Request("https://app.shipwith.si/download/mac"));
    expect(arm.status).toBe(302);
    expect(arm.headers.get("location")).toBe(`${DESKTOP_FEED}/shipwith-0.1.0-arm64.dmg`);
    const intel = await handleMacDownload(new Request("https://app.shipwith.si/download/mac?arch=x64"));
    expect(intel.headers.get("location")).toBe(`${DESKTOP_FEED}/shipwith-0.1.0-x64.dmg`);
  });

  it("treats an unknown arch as Apple silicon", async () => {
    feed(FEED);
    const res = await handleMacDownload(new Request("https://app.shipwith.si/download/mac?arch=../../etc"));
    expect(res.headers.get("location")).toBe(`${DESKTOP_FEED}/shipwith-0.1.0-arm64.dmg`);
  });

  it("answers 503 (not a broken redirect) before the first release or when the feed is down", async () => {
    feed("Not found", 404);
    expect((await handleMacDownload(new Request("https://app.shipwith.si/download/mac"))).status).toBe(503);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect((await handleMacDownload(new Request("https://app.shipwith.si/download/mac"))).status).toBe(503);
  });
});
