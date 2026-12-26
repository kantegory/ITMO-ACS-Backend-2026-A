#!/bin/bash
set -eu
cd /opt/sentry-26.12.2
export DOCKER_CONFIG=$PWD/.docker COMPOSE_PARALLEL_LIMIT=1
systemctl start sentrylab.slice
if ! grep -q "^/opt/sentry-lab6.swap " /proc/swaps; then swapon /opt/sentry-lab6.swap; fi
for group in "nginx" "taskbroker snuba-errors-consumer" "taskworker" "events-consumer" "post-process-forwarder-errors"; do
  if [ "$(docker compose ps --status running -q $group | wc -l)" -eq "$(wc -w <<< "$group")" ]; then continue; fi
  test "$(cat /sys/fs/cgroup/sentrylab.slice/memory.current)" -lt 4194304000 || { echo "Budget reached"; exit 1; }
  curl -fsS --max-time 8 http://127.0.0.1:8000/health >/dev/null
  docker compose up -d --wait --wait-timeout 240 $group
done
echo "Ready"
