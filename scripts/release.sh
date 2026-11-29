#!/usr/bin/env bash
# Deploys main to production (app.shipwith.si) from this machine: the steps of
# .github/workflows/deploy.yml, for when Actions can't run. In order:
#   1. main, clean, and the same commit as origin/main
#   2. ci-local passed on that commit (it runs now unless an earlier full run stamped it)
#   3. wrangler is signed in; note the live version for the rollback line
#   4. pending D1 migrations only add (scripts/check-migrations.mjs)
#   5. apply them, then deploy the Worker and the computer image (scripts/deploy.sh), tagged with the commit
#   6. app.shipwith.si/api/health answers
#
# Usage: scripts/release.sh             # deploy
#        scripts/release.sh --dry-run   # steps 1-4 and a build, nothing changes
#        scripts/release.sh --skip-ci   # skip step 2 (say why in the commit or PR)
#
# Roll the Worker back: cd apps/server && npx wrangler rollback <version> --env=""
# (the summary names the version that was live before). The computer image isn't rolled back by
# that; release an older commit for it.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

DRY_RUN=false
SKIP_CI=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --skip-ci) SKIP_CI=true ;;
    -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done
die() { echo "release: $*" >&2; exit 1; }
step() { echo; echo "== $*"; }

step "1. Checking the checkout"
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || die "not on main (git switch main)."
git diff --quiet && git diff --cached --quiet || die "uncommitted changes; commit or stash them."
untracked="$(git ls-files --others --exclude-standard -- apps packages scripts)"
[ -z "$untracked" ] || die "untracked files would ship with the build:
$untracked"
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "main isn't origin/main (git pull --ff-only, or push first)."
SHA="$(git rev-parse HEAD)"
SHORT="${SHA:0:7}"
echo "main at $SHORT: $(git log -1 --format=%s)"

step "2. Checks"
if [ -f "node_modules/.cache/ci-local/$SHA" ]; then
  echo "ci-local already passed on $SHORT."
elif $SKIP_CI; then
  echo "Skipped (--skip-ci)."
else
  scripts/ci-local.sh || die "ci-local failed; nothing was deployed."
fi

cd apps/server
export WRANGLER_SEND_METRICS=false

step "3. Cloudflare sign-in"
npx wrangler whoami >/dev/null 2>&1 || die "wrangler isn't signed in (npx wrangler login)."
BEFORE="$(npx wrangler deployments status --env="" 2>/dev/null | grep -oE '[0-9a-f]{8}-[0-9a-f-]{27}' | head -1 || true)"
echo "Live now: ${BEFORE:-unknown}"

step "4. Pending migrations"
listing="$(npx wrangler d1 migrations list DB --remote --env="")" || die "couldn't list the remote migrations."
printf '%s\n' "$listing" | node ../../scripts/check-migrations.mjs ||
  die "a pending migration changes existing data. Apply it by hand (npx wrangler d1 migrations apply DB --remote --env=\"\" from apps/server), then run this again."

if $DRY_RUN; then
  step "Dry run: build and bundle, nothing deployed"
  "$ROOT/scripts/deploy.sh" --dry-run --outdir "$(mktemp -d)"
  echo
  echo "Dry run passed for $SHORT."
  exit 0
fi

# Before the new code, so it never runs against a database missing its tables.
step "5. Migrations and deploy"
npx wrangler d1 migrations apply DB --remote --env=""
log="$(mktemp)"
"$ROOT/scripts/deploy.sh" --tag "$SHORT" --message "main $SHORT, release.sh" 2>&1 | tee "$log"
AFTER="$(grep -oE 'Current Version ID: [0-9a-f-]+' "$log" | awk '{print $4}' || true)"

step "6. Health check"
ok=false
for _ in $(seq 1 12); do
  if curl -fsS https://app.shipwith.si/api/health | grep -q '"name":"shipwith"'; then ok=true; break; fi
  sleep 10
done

echo
echo "Deployed $SHORT as ${AFTER:-an unknown version}."
[ -n "$BEFORE" ] && echo "Roll back the Worker with: cd apps/server && npx wrangler rollback $BEFORE --env=\"\""
$ok || die "app.shipwith.si/api/health didn't answer within two minutes of the deploy."
echo "app.shipwith.si is answering."
