# Drake's always-on computer: one per account, shared by all of the account's bots.
# Runs on Cloudflare Containers; the Computer Durable Object execs into it and
# snapshots /workspace to R2 before it sleeps.
FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash ca-certificates curl wget git jq ripgrep tree unzip zip tar gzip \
      python3 python3-pip python3-venv build-essential sqlite3 \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*
RUN useradd -m -s /bin/bash drake && mkdir -p /workspace && chown drake:drake /workspace
WORKDIR /workspace
# Keep the container alive; all work arrives through exec.
CMD ["sleep", "infinity"]
