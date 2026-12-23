#!/usr/bin/env bash
set -euo pipefail

interface=${1:?Укажите внешний сетевой интерфейс}

for binary in iptables ip6tables; do
  tool="/var/lib/rancher/k3s/data/current/bin/aux/$binary"
  rule=(-i "$interface" -p tcp -m multiport --dports 6443,10250 -j DROP)
  "$tool" -w -C INPUT "${rule[@]}" 2>/dev/null || "$tool" -w -I INPUT 1 "${rule[@]}"
  rule=(-i "$interface" -p udp --dport 8472 -j DROP)
  "$tool" -w -C INPUT "${rule[@]}" 2>/dev/null || "$tool" -w -I INPUT 1 "${rule[@]}"
done
