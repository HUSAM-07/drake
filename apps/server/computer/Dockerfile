# shipwith's always-on computer: one per account, shared by all of the account's bots.
# Runs on Cloudflare Containers; the Computer Durable Object execs into it and
# snapshots /workspace to R2 before it sleeps.
# When you change this file, bump IMAGE_REV in src/do/computer.ts (or snapshots keep the old image).
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
# iproute2 brings `ss`, which the preview panel uses to list running dev servers.
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash ca-certificates curl wget git jq ripgrep tree unzip zip tar gzip iproute2 \
      python3 python3-pip python3-venv build-essential sqlite3 \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*
# Claude Code, unmodified, for cloud coding agents. Each user signs in with their own Claude plan or
# key through Anthropic's own flow; credentials stay in this container, outside /workspace.
# (No `claude --version` here: on an arm64 build machine the x86-64 binary runs under emulation,
# where its Bun runtime aborts. It runs natively on Cloudflare; the Computer probes it there.)
RUN npm install -g @anthropic-ai/claude-code
# uid 1001 is what the old "drake" user got (ubuntu:24.04 already has "ubuntu" at 1000), so
# /workspace restored from older backups keeps its owner.
RUN useradd -m -u 1001 -s /bin/bash shipwith && mkdir -p /workspace && chown shipwith:shipwith /workspace
WORKDIR /workspace
# Keep the container alive; all work arrives through exec.
CMD ["sleep", "infinity"]
