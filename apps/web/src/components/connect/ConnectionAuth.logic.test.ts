import type { AuthFlow } from "@shipwith/core";
import { describe, expect, it } from "vitest";
import { authButton, callbackCode, credentialsPayload, credentialsReady, flowError, phaseCopy } from "./ConnectionAuth.logic";

const flow = (over: Partial<AuthFlow>): AuthFlow => ({ id: "flow_1", connectionId: "con_1", phase: "waiting", expiresAt: 0, ...over });
const fields = [
  { id: "apiKey", label: "API key", secret: true },
  { id: "baseUrl", label: "Server URL (optional)", secret: false },
];

describe("phase copy", () => {
  it("says what to do for each interaction", () => {
    expect(phaseCopy(flow({ phase: "starting" }))).toBe("Starting…");
    expect(phaseCopy(flow({ interaction: { kind: "browser", url: "https://x" } }))).toBe("Finish signing in in your browser.");
    expect(phaseCopy(flow({ interaction: { kind: "terminal", command: "claude auth login", sessionId: "s" } }))).toBe("Finish in the terminal below.");
    expect(phaseCopy(flow({ phase: "verifying", interaction: { kind: "credentials", fields } }))).toBe("Checking the key…");
    expect(phaseCopy(flow({ phase: "verifying" }))).toBe("Checking your account…");
    expect(phaseCopy(flow({ phase: "succeeded", message: "Connected: 23 models." }))).toBe("Connected: 23 models.");
    expect(phaseCopy(flow({ phase: "succeeded" }))).toBe("Signed in.");
  });

  it("keeps a rejected key's reason on the form", () => {
    expect(flowError(flow({ interaction: { kind: "credentials", fields }, message: "Anthropic didn't accept that key." }))).toBe("Anthropic didn't accept that key.");
    expect(flowError(flow({ interaction: { kind: "terminal", command: "c", sessionId: "s" }, message: "Run `c` on your machine" }))).toBeNull();
    expect(flowError(flow({ phase: "failed", message: "This sign-in expired. Start again." }))).toBe("This sign-in expired. Start again.");
  });
});

describe("the button", () => {
  it("moves Sign in → Cancel → Try again → Change account", () => {
    expect(authButton(null, false)).toBe("sign_in");
    expect(authButton(flow({ phase: "waiting" }), false)).toBe("cancel");
    expect(authButton(flow({ phase: "verifying" }), false)).toBe("cancel");
    expect(authButton(flow({ phase: "failed" }), false)).toBe("try_again");
    expect(authButton(flow({ phase: "cancelled" }), true)).toBe("try_again");
    expect(authButton(flow({ phase: "succeeded" }), false)).toBe("change_account");
    expect(authButton(null, true)).toBe("change_account");
  });
});

describe("credentials", () => {
  it("needs every required field, and sends only what was filled", () => {
    expect(credentialsReady(fields, { apiKey: "  " })).toBe(false);
    expect(credentialsReady(fields, { apiKey: "sk-1" })).toBe(true);
    expect(credentialsPayload(fields, { apiKey: " sk-1 ", baseUrl: " " })).toEqual({ apiKey: "sk-1" });
  });

  it("finds the code in a pasted callback address", () => {
    expect(callbackCode("https://app.shipwith.si/app/connect/openrouter?flow=f&connection=c&code=abc123")).toBe("abc123");
    expect(callbackCode("abc123xyz")).toBe("abc123xyz");
    expect(callbackCode("https://example.com/no-code")).toBeNull();
    expect(callbackCode("")).toBeNull();
  });
});
