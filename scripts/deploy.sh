#!/usr/bin/env bash
# Build the web app and deploy the app server (Worker + Computer container) to Cloudflare.
# Production deploys run from GitHub Actions on every green push to main (.github/workflows/deploy.yml);
# this is the manual fallback, and scripts/release.sh wraps it with deploy.yml's checks (prefer that).
# It doesn't apply D1 migrations: run those first.
# Uses Docker if its daemon is reachable, otherwise Podman through scripts/podman-docker.sh.
#
# Requires: pnpm deps installed, `wrangler login`, and Docker or Podman.
# Usage: scripts/deploy.sh [extra wrangler deploy args]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if ! docker info >/dev/null 2>&1; then
  command -v podman >/dev/null || { echo "Neither a Docker daemon nor podman is available" >&2; exit 1; }
  # `podman machine start` fails if the VM is already running; only start it when it's down.
  podman info >/dev/null 2>&1 || podman machine start
  # The VM's clock drifts while the Mac sleeps, and apt then rejects Ubuntu's package
  # index as "not valid yet". Set it from the host clock.
  podman machine ssh "sudo date -u -s '$(date -u +%Y-%m-%dT%H:%M:%S)'" >/dev/null 2>&1 || true
  export WRANGLER_DOCKER_BIN="$ROOT/scripts/podman-docker.sh"
  echo "Building the container image with Podman"
fi

cd "$ROOT"
# Fall back to the pinned pnpm when it isn't installed globally.
if command -v pnpm >/dev/null; then PNPM=(pnpm); else PNPM=(npx -y pnpm@10.28.0); fi
"${PNPM[@]}" --filter @shipwith/web build
cd apps/server
# --env="" targets the top-level (production) config rather than `dev`.
npx wrangler deploy --env="" "$@"
