#!/usr/bin/env bash
# A `docker` stand-in for wrangler that runs everything on Podman, for machines without
# Docker Desktop. Point wrangler at it with WRANGLER_DOCKER_BIN (scripts/deploy.sh does).
#
# Plain `podman` doesn't work as WRANGLER_DOCKER_BIN for two reasons:
#  - wrangler builds with buildx-only flags (--load, --provenance=false), which podman
#    rejects. Podman always loads the image locally, so they can simply be dropped.
#  - podman recompresses layers on push, so the digest the registry receives differs from
#    the local one, and podman doesn't record it in RepoDigests. wrangler reads RepoDigests
#    after the push to pin the image, and the deploy then fails with
#    IMAGE_REGISTRY_DOESNT_CONTAIN_IMAGE. The shim saves the pushed digest
#    (--digestfile) and reports it when wrangler inspects the pushed tag.
set -euo pipefail
STATE="${PODMAN_DIGEST_DIR:-${TMPDIR:-/tmp}/shipwith-podman-digests}"
mkdir -p "$STATE"
key() { echo "$1" | tr '/:@' '___'; }

case "${1:-}" in
  build)
    args=()
    for a in "$@"; do
      case "$a" in --load|--provenance*) ;; *) args+=("$a") ;; esac
    done
    exec podman "${args[@]}"
    ;;
  push)
    ref="${*: -1}"
    exec podman push --digestfile "$STATE/$(key "$ref")" "${@:2}"
    ;;
  image)
    if [ "${2:-}" = "inspect" ] && [[ "$*" == *RepoDigests* ]] && [ -f "$STATE/$(key "${3:-}")" ]; then
      echo "[\"${3%:*}@$(cat "$STATE/$(key "$3")")\"]"
      exit 0
    fi
    ;;
esac
exec podman "$@"
