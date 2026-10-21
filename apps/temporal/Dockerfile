# shipwith Temporal engine image: Temporal dev server (SQLite) + shipwith worker + HTTP bridge.
# Runs on Cloudflare Containers (see cloudflare/wrangler.jsonc) or anywhere Docker runs.
# For production durability, point TEMPORAL_ADDRESS at Temporal Cloud (or a managed
# cluster) and set RUN_EMBEDDED_TEMPORAL=0 — the image then runs only worker + bridge.
#
# Build from the repo root:  docker build -f apps/temporal/Dockerfile .
FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core packages/core
COPY apps/temporal apps/temporal
RUN pnpm install --frozen-lockfile --filter @shipwith/temporal... && pnpm --filter @shipwith/temporal build \
 && pnpm --filter @shipwith/temporal deploy --prod --legacy /out

FROM node:22-bookworm-slim
ARG TEMPORAL_CLI_VERSION=1.4.1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tini \
 && curl -fsSL "https://github.com/temporalio/cli/releases/download/v${TEMPORAL_CLI_VERSION}/temporal_cli_${TEMPORAL_CLI_VERSION}_linux_amd64.tar.gz" | tar -xz -C /usr/local/bin temporal \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/temporal/dist ./dist
COPY apps/temporal/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && mkdir -p /data
ENV PORT=8080 TEMPORAL_ADDRESS=127.0.0.1:7233 RUN_EMBEDDED_TEMPORAL=1
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
