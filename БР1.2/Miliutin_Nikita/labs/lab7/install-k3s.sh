#!/usr/bin/env bash
set -euo pipefail

lab=$(cd -- "$(dirname -- "$0")" && pwd)
interface=${1:?Укажите внешний сетевой интерфейс VPS}
[[ $interface =~ ^[[:alnum:]_.:-]+$ ]]
ip link show dev "$interface" > /dev/null

install -D -m 755 "$lab/api-firewall.sh" /usr/local/sbin/br-lab7-api-firewall
install -d /etc/systemd/system/k3s.service.d
cat > /etc/systemd/system/k3s.service.d/lab7-firewall.conf <<UNIT
[Service]
ExecStartPost=/usr/local/sbin/br-lab7-api-firewall $interface
UNIT

tmp=$(mktemp)
trap 'rm -f -- "$tmp"' EXIT
curl -fsSL https://get.k3s.io -o "$tmp"
INSTALL_K3S_VERSION=v1.37.3+k3s1 sh "$tmp" server --disable=metrics-server --secrets-encryption
k3s kubectl wait --for=condition=Ready node --all --timeout=180s
k3s kubectl apply -f "$lab/k8s/traefik-values.yaml"
# Existing Service objects can retain already allocated NodePorts.
k3s kubectl -n kube-system get service traefik >/dev/null 2>&1 &&
  k3s kubectl -n kube-system patch service traefik --type=merge \
    -p '{"spec":{"allocateLoadBalancerNodePorts":false,"ports":[{"name":"web","port":80,"targetPort":"web","protocol":"TCP"},{"name":"websecure","port":443,"targetPort":"websecure","protocol":"TCP"}]}}'
systemctl is-active k3s
