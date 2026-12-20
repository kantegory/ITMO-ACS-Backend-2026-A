#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 2 ]]; then
  echo "bash compare.sh results/before-load-... results/after-load-..." >&2
  exit 2
fi

printf '| Прогон | Группа | RPS | p95, мс | p99, мс | Ошибки, %% |\n'
printf '|---|---|---:|---:|---:|---:|\n'
for dir in "$@"; do
  jq -r --arg run "$(basename "$dir")" '
    def fmt: if type == "number" then (. * 100 | round / 100 | tostring) else "—" end;
    .metrics as $m | ("read", "login", "write") as $k |
    $m["http_req_duration{kind:\($k)}"] as $latency |
    $m["http_req_failed{kind:\($k)}"] as $errors |
    ($errors.value // $errors.rate) as $error_rate |
    [$run, $k, ($m["http_reqs{kind:\($k)}"].rate | fmt),
     ($latency["p(95)"] | fmt), ($latency["p(99)"] | fmt),
     ($error_rate | if . == null then . else . * 100 end | fmt)] |
    "| " + join(" | ") + " |"
  ' "$dir/summary.json"
done
