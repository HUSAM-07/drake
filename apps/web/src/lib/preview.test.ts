// The preview panel's address bar and labels (preview.ts).
import { describe, expect, it } from "vitest";
import { parseAddress, previewLabel } from "./preview";

describe("parseAddress", () => {
  const current = { port: 5173, path: "/" };
  it("reads ports in the forms people type", () => {
    for (const s of ["localhost:5173", "http://localhost:5173", "127.0.0.1:5173", ":5173", "5173"]) expect(parseAddress(s, null), s).toEqual({ port: 5173, path: "/" });
    expect(parseAddress("http://0.0.0.0:3000/docs?x=1", null)).toEqual({ port: 3000, path: "/docs?x=1" });
  });
  it("opens a bare path on the current port", () => {
    expect(parseAddress("/settings", current)).toEqual({ port: 5173, path: "/settings" });
    expect(parseAddress("/settings", null)).toBeNull();
  });
  it("refuses other sites and ports outside 1024-65535", () => {
    for (const s of ["https://example.com", "example.com:5173", "localhost:80", "localhost:70000", ""]) expect(parseAddress(s, current), s).toBeNull();
  });
});

describe("previewLabel", () => {
  it("names a preview like localhost", () => {
    expect(previewLabel({ port: 5173, path: "/" })).toBe("localhost:5173");
    expect(previewLabel({ port: 3000, path: "/a?b=1" })).toBe("localhost:3000/a?b=1");
  });
});
