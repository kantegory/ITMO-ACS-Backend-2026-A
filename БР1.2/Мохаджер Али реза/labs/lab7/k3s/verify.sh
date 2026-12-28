#!/bin/bash
set -euo pipefail
k(){ sudo k3s kubectl "$@"; }
date -u
sudo systemctl is-active k3s
sudo systemctl is-enabled k3s
k wait --for=condition=Ready nodes --all --timeout=90s
k get nodes
for deploy in coredns traefik local-path-provisioner metrics-server;do
 k -n kube-system rollout status "deployment/$deploy" --timeout=90s
done
k -n kube-system get pods,svc
k get storageclass
k get ingressclass
k get namespace carpetshop
sudo iptables -t raw -S PREROUTING | grep 30000:32767
curl --max-time 8 -fsS http://127.0.0.1/api/v1/carpets -o /dev/null -w "Shop HTTP %{http_code}\n"
k top nodes


k get --raw=/readyz; echo
curl -s -o /dev/null -w 'Traefik (no routes): HTTP %{http_code}\n' http://10.128.0.8:30080/
docker ps --format '{{.Names}} {{.Status}}'
