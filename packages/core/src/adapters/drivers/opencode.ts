// OpenCode driver: `opencode acp`, the Agent Client Protocol server OpenCode ships for editors, run
// through the generic ACP session (drivers/acp.ts). OpenCode signs in to its model providers with
// its own `opencode auth login` (and offers free models without one); we never see the keys.
//
// Why ACP rather than `opencode serve` (HTTP + SSE): every driver talks to its CLI over a
// ProcessHost, which carries stdio and not HTTP, and stdio is what the replay fixtures record.
// OpenCode's ACP server has what we need: session/load to resume, and native `plan` and `build`
// modes through session/set_mode, so plan turns are read-only by OpenCode's own rules.
import { acpAgent, type AcpAgentSpec } from "./acp";

export const OPENCODE_SPEC: AcpAgentSpec = {
  id: "opencode",
  label: "OpenCode",
  vendor: "opencode",
  command: "opencode",
  args: () => ["acp"],
  // `opencode acp` has no model flag; the session lists its models and session/set_model picks one.
  setModel: true,
  modes: { plan: "plan", build: "build" },
  probe: { version: "opencode --version" },
  login: { command: "opencode auth login", logout: "opencode auth logout" },
  capabilities: {
    hosts: ["node"],
    subscriptionLogin: true,
    resume: true,
    interrupt: true,
    turns: { interrupt: true, steer: "restart", queue: true },
    sessions: { resume: true, modelSwitchInSession: false, fork: false },
    // Plan mode is OpenCode's own; build mode runs its tools under its own permission config.
    approvals: { structured: true, modes: ["plan", "auto"] },
    planning: { planMode: true, emitsPlan: false, questions: false },
    context: { systemPrompt: "none", mcpTools: false, images: false },
    streaming: { text: true, reasoning: true, toolOutput: true },
  },
};

export const opencodeDriver = acpAgent(OPENCODE_SPEC);
