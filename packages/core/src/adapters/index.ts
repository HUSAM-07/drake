// The adapter families: agent drivers (where the model work happens), process hosts (where they
// run), source control (where the code lives) and deploy targets (where the app goes).
import { DriverRegistry } from "./agent";
import { claudeCodeDriver } from "./drivers/claude-code";
import { codexDriver } from "./drivers/codex";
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
export * from "./drivers/shipwith";
export * from "./process";
export * from "./scm";
export * from "./scm/github";

/** Every host's drivers: the user's own Claude Code and Codex, and ours for API keys. */
export const defaultDrivers = () => new DriverRegistry().register(claudeCodeDriver).register(codexDriver).register(shipwithDriver);
