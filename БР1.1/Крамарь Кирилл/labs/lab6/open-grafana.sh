#!/usr/bin/env bash
# Open the private Grafana dashboard on a Mac.
set -euo pipefail
url=http://127.0.0.1:13300
if ! curl --noproxy '*' -fsS --max-time 2 "$url/api/dashboards/uid/itmo-recipes-lr6" >/dev/null 2>&1; then
  key="${1:?Укажите путь к SSH-ключу ВМ VK Cloud}"
  ssh -fNT -i "$key" -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
    -o 'ProxyCommand=nc -b en0 -G 12 %h %p' \
    -L 127.0.0.1:13300:127.0.0.1:3300 ubuntu@90.156.214.237
fi
open "$url/d/itmo-recipes-lr6/recipes"
