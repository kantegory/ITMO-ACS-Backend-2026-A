#!/usr/bin/env bash
# One-time installation on the K3s VM as an existing administrator.
set -euo pipefail
umask 077

if [[ $(id -u) != 0 || $# != 1 ]]; then
  printf 'Usage as root: bash %s SSH_PUBLIC_KEY_FILE\n' "$0" >&2
  exit 1
fi

account=hw8-deploy
home=/var/lib/hw8-deploy
files=$(cd -- "$(dirname -- "$0")" && pwd)
read -r key_type key_data _ < "$1"
[[ $key_type == ssh-ed25519 && $key_data =~ ^[A-Za-z0-9+/=]+$ ]]
ssh-keygen -l -f "$1" >/dev/null
kubectl get namespace lab7 -o name

if ! getent passwd "$account" >/dev/null; then
  useradd -m -d "$home" -s /bin/bash -c 'Dedicated Lab 7 CI release' "$account"
fi
test "$(getent passwd "$account" | cut -d: -f6)" = "$home"
install -d -o root -g root -m 0755 "$home" "$home/.ssh" /usr/local/libexec
install -d -o "$account" -g "$account" -m 0700 "$home/run"
install -d -o root -g "$account" -m 0750 /etc/hw8-deploy
install -o root -g root -m 0755 "$files/deploy.py" /usr/local/libexec/hw8-deploy

kubectl apply -f "$files/rbac.yaml"
for name in hw8-ghcr-a hw8-ghcr-b; do
  if [[ -z $(kubectl -n lab7 get secret "$name" --ignore-not-found -o name) ]]; then
    printf '{"auths":{}}' | kubectl -n lab7 create secret generic "$name" \
      --type=kubernetes.io/dockerconfigjson --from-file=.dockerconfigjson=/dev/stdin
  fi
done

if [[ ! -s /etc/hw8-deploy/kubeconfig ]]; then
  temp=$(mktemp -d /tmp/hw8-csr.XXXXXX)
  trap 'rm -rf -- "$temp"' EXIT
  csr="hw8-deployer-$(date -u +%Y%m%d%H%M%S)"
  openssl req -new -newkey rsa:3072 -nodes -subj '/CN=hw8-deployer' \
    -keyout "$temp/client.key" -out "$temp/client.csr" 2>/dev/null
  request=$(base64 -w0 < "$temp/client.csr")
  kubectl create -f - <<YAML
apiVersion: certificates.k8s.io/v1
kind: CertificateSigningRequest
metadata:
  name: $csr
spec:
  request: $request
  signerName: kubernetes.io/kube-apiserver-client
  expirationSeconds: 7776000
  usages: [client auth]
YAML
  kubectl certificate approve "$csr"
  for _ in {1..30}; do
    certificate=$(kubectl get csr "$csr" -o jsonpath='{.status.certificate}')
    [[ -z $certificate ]] || break
    sleep 1
  done
  test -n "$certificate"
  printf '%s' "$certificate" | base64 -d > "$temp/client.crt"

  config="$temp/kubeconfig"
  kubectl --kubeconfig="$config" config set-cluster k3s --server=https://127.0.0.1:6443 \
    --certificate-authority=/var/lib/rancher/k3s/server/tls/server-ca.crt --embed-certs=true
  kubectl --kubeconfig="$config" config set-credentials hw8-deployer \
    --client-certificate="$temp/client.crt" --client-key="$temp/client.key" --embed-certs=true
  kubectl --kubeconfig="$config" config set-context release --cluster=k3s --user=hw8-deployer --namespace=lab7
  kubectl --kubeconfig="$config" config use-context release
  install -o root -g "$account" -m 0640 "$config" /etc/hw8-deploy/kubeconfig
fi

install -o root -g root -m 0644 /dev/null "$home/.ssh/authorized_keys"
printf 'restrict,command="/usr/local/libexec/hw8-deploy" %s %s\n' \
  "$key_type" "$key_data" > "$home/.ssh/authorized_keys"

runuser -u "$account" -- env SSH_ORIGINAL_COMMAND=probe /usr/local/libexec/hw8-deploy
