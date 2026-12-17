#!/usr/bin/env bash
# Double-click in Finder, or run from Terminal, to preview the MkDocs site.
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -x .venv/bin/mkdocs ]]; then
  if [[ -x /usr/bin/python3 ]]; then
    /usr/bin/python3 -m venv .venv
  else
    python3 -m venv .venv
  fi
  .venv/bin/python -m pip install -r requirements.txt
fi

.venv/bin/mkdocs build --strict
url=http://127.0.0.1:8009/
if curl --noproxy '*' -fsS --max-time 2 "$url" >/dev/null 2>&1; then
  printf '\nDocumentation is already running at %s\n' "$url"
  open "$url"
  exit 0
fi

.venv/bin/mkdocs serve -a 127.0.0.1:8009 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
for _ in {1..30}; do
  if curl --noproxy '*' -fsS --max-time 2 "$url" >/dev/null 2>&1; then
    printf '\nDocumentation is ready at %s\n' "$url"
    printf 'Keep this Terminal window open during the defense.\n\n'
    open "$url"
    wait "$server_pid"
    exit $?
  fi
  sleep 0.2
done
echo 'MkDocs did not become available on port 8009' >&2
exit 1
