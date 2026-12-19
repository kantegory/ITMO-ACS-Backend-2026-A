#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
context=${KUBE_CONTEXT:-colima-itmo-lab7}
id=${1:-}
multiplier=${2:-}
duration=${3:-}
fresh_connections=${K6_NO_VU_CONNECTION_REUSE:-false}
if [[ ! "$id" =~ ^[a-z][a-z0-9-]{0,40}[a-z0-9]$ || ! "$multiplier" =~ ^[1-9][0-9]*$ || ! "$duration" =~ ^[1-9][0-9]*$ || ! "$fresh_connections" =~ ^(true|false)$ ]]; then
  echo 'Usage: ./run-load.sh test-id rate-multiplier duration-seconds' >&2
  exit 2
fi
job=k6-$id
k() { kubectl --context "$context" -n jobsearch-perf "$@"; }

k create configmap jobsearch-k6 --from-file=jobsearch.k6.js=../../homeworks/hw10/jobsearch.k6.js \
  --dry-run=client -o yaml | k apply -f -

cat <<YAML | k create -f -
apiVersion: batch/v1
kind: Job
metadata:
  name: $job
spec:
  backoffLimit: 0
  activeDeadlineSeconds: $((duration + 180))
  template:
    spec:
      restartPolicy: Never
      automountServiceAccountToken: false
      securityContext:
        fsGroup: 12345
      containers:
        - name: k6
          image: grafana/k6:1.6.1
          command: [/bin/sh, -c]
          args:
            - |
              rc=0
              k6 run -o experimental-prometheus-rw --tag "testid=$id" /test/jobsearch.k6.js || rc=\$?
              if [ -s /results/summary.json ]; then
                printf 'K6_SUMMARY_JSON '
                tr -d '\\n' </results/summary.json
                printf '\\n'
              fi
              printf 'K6_EXIT_CODE %s\\n' "\$rc"
              exit "\$rc"
          env:
            - {name: BASE_URL, value: 'http://jobsearch-api/v1'}
            - {name: PROFILE, value: load}
            - {name: RATE_MULTIPLIER, value: '$multiplier'}
            - {name: LOAD_DURATION_SECONDS, value: '$duration'}
            - {name: SUMMARY_PATH, value: /results/summary.json}
            - {name: K6_NO_USAGE_REPORT, value: 'true'}
            - {name: K6_NO_VU_CONNECTION_REUSE, value: '$fresh_connections'}
            - {name: K6_PROMETHEUS_RW_SERVER_URL, value: 'http://perf-prometheus:9090/api/v1/write'}
            - {name: K6_PROMETHEUS_RW_TREND_STATS, value: 'p(95),p(99)'}
            - {name: K6_PROMETHEUS_RW_STALE_MARKERS, value: 'true'}
          resources:
            requests: {cpu: 100m, memory: 64Mi}
          volumeMounts:
            - {name: script, mountPath: /test, readOnly: true}
            - {name: result, mountPath: /results}
      volumes:
        - name: script
          configMap: {name: jobsearch-k6}
        - name: result
          emptyDir: {}
YAML

log=$(mktemp)
trap 'rm -f "$log"' EXIT
k logs -f "job/$job" --pod-running-timeout=150s | tee "$log"
awk '$1 == "K6_SUMMARY_JSON" { sub(/^K6_SUMMARY_JSON /, ""); print }' "$log" > "results/$id.json"
if [[ ! -s "results/$id.json" ]]; then
  rm -f "results/$id.json"
  printf 'No k6 summary for %s. Check kubectl logs job/%s.\n' "$id" "$job" >&2
  exit 1
fi
exit "$(awk '$1 == "K6_EXIT_CODE" { print $2 }' "$log")"
