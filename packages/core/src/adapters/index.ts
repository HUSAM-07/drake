// The adapter families: agent drivers (where the model work happens), process hosts (where they
// run), source control (where the code lives) and deploy targets (where the app goes).
import { DriverRegistry } from "./agent";
import { claudeCodeDriver } from "./drivers/claude-code";
import { acpDrivers } from "./drivers/acp";
import { codexDriver } from "./drivers/codex";
import { cursorDriver } from "./drivers/cursor";
import { opencodeDriver } from "./drivers/opencode";
import { shipwithDriver } from "./drivers/shipwith";

export * from "./agent";
export * from "./backend/supabase";
export * from "./build";
export * from "./deploy";
export * from "./deploy/cloudflare";
export * from "./deploy/shipwith-cloudflare";
export * from "./deploy/vercel";
export * from "./drivers/claude-code";
export * from "./drivers/codex";
export * from "./drivers/acp";
export * from "./drivers/opencode";
export * from "./drivers/cursor";
export * from "./drivers/shipwith";
export * from "./process";
export * from "./scm";
export * from "./scm/github";

/** Every host's drivers: the user's own agent CLIs (Claude Code, Codex, OpenCode, Cursor, the ACP agents), and ours for API keys. */
export const defaultDrivers = () => {
  const r = new DriverRegistry().register(claudeCodeDriver).register(codexDriver).register(shipwithDriver).register(opencodeDriver).register(cursorDriver);
  for (const d of acpDrivers()) r.register(d);
  return r;
};
