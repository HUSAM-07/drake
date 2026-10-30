// dist/runner.mjs: the runner on its own, for the Mac app, which runs it with Electron as Node
// (`runner.mjs --config-fd 3`). Without `--config-fd` it is `shipwith runner` with the CLI's sign-in.
import { RUNNER_EXIT } from "@shipwith/core";
import { loadConfig } from "./client";
import { runRunner } from "./runner";
import { runFromFd } from "./runner-fd";

const i = process.argv.indexOf("--config-fd");
if (i === -1) {
  await runRunner({ cfg: loadConfig() });
} else {
  const fd = Number(process.argv[i + 1]);
  if (!Number.isInteger(fd) || fd < 3) {
    console.error("✗ --config-fd needs a file descriptor number of 3 or more");
    process.exit(RUNNER_EXIT.config);
  }
  // The parent going away (crash, force quit) must not leave an orphan runner holding jobs.
  process.on("disconnect", () => process.exit(0));
  process.exit(await runFromFd(fd));
}
