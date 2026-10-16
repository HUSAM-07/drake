#!/bin/sh
set -e
if [ "${RUN_EMBEDDED_TEMPORAL:-1}" = "1" ]; then
  temporal server start-dev --headless --ip 127.0.0.1 --port 7233 --db-filename /data/temporal.db &
  for i in $(seq 1 60); do
    temporal operator cluster health --address 127.0.0.1:7233 >/dev/null 2>&1 && break
    sleep 1
  done
fi
exec node dist/main.js
