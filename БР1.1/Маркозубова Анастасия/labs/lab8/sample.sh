#!/usr/bin/env bash
set -euo pipefail
source "$HOME/backend-kubernetes/kubectl.sh"
for ((i=0;i<${1:-35};i++)); do
  date -u '+%Y-%m-%dT%H:%M:%SZ'
  k -n backend-lab7 get deployment reference-service --no-headers
  k -n backend-lab7 get hpa --no-headers
  k -n backend-lab7 top pod -l app=reference-service --no-headers 2>/dev/null || true
  sleep 5
done
