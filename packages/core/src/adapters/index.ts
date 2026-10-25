// The adapter families: agent drivers (where the model work happens), process hosts (where they
// run), source control (where the code lives) and deploy targets (where the app goes).
import { DriverRegistry } from "./agent";
import { claudeCodeDriver } from "./drivers/claude-code";
import { codexDriver } from "./drivers/codex";

export * from "./agent";
export * from "./backend/supabase";
export * from "./build";
export * from "./deploy";
export * from "./deploy/cloudflare";
export * from "./deploy/shipwith-cloudflare";
export * from "./deploy/vercel";
export * from "./drivers/claude-code";
export * from "./drivers/codex";
export * from "./process";
export * from "./scm";
export * from "./scm/github";

/** Every host's drivers. The server's own harness ("shipwith") isn't a host driver. */
export const defaultDrivers = () => new DriverRegistry().register(claudeCodeDriver).register(codexDriver);
