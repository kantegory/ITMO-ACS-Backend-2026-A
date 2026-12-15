#!/usr/bin/env bash
# Run once over SSH on a fresh Ubuntu 24.04 VM with the registry reader attached.
set -euo pipefail

if [[ $# != 2 || -z "${SSH_CONNECTION:-}" || ! $2 =~ ^[a-z0-9]{20}$ ]]; then
    echo "Usage over SSH: bash bootstrap.sh <public-ipv4> <yc-registry-id>" >&2
    exit 2
fi
ip=$(python3 -c 'from ipaddress import IPv4Address; import sys; print(IPv4Address(sys.argv[1]))' "$1")
registry=$2
cloud=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
read -r peer _ <<< "$SSH_CONNECTION"
if { sudo test -e /etc/rancher/k3s/config.yaml || sudo test -e /etc/rancher/k3s/k3s.yaml; } &&
   ! sudo grep -qs '^# RecipeHub HW8$' /etc/rancher/k3s/config.yaml; then
    echo "Refusing to overwrite an unrelated cluster configuration" >&2
    exit 1
fi

if ! command -v ufw >/dev/null; then
    sudo apt-get update
    sudo apt-get install -y --no-install-recommends ufw
fi
sudo ufw allow from "$peer" to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 6443/tcp
sudo ufw allow from 10.42.0.0/16
sudo ufw allow from 10.43.0.0/16
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw --force enable

# K3s discovers this provider before kubelet starts. No static registry password.
provider=/var/lib/rancher/credentialprovider
sudo install -d -m 0700 "$provider/bin" /etc/rancher/k3s
sudo install -m 0700 "$cloud/yc-pull.py" "$provider/bin/yc-pull"
sudo tee "$provider/config.yaml" >/dev/null <<EOF
apiVersion: kubelet.config.k8s.io/v1
kind: CredentialProviderConfig
providers:
  - name: yc-pull
    matchImages: ["cr.yandex/$registry/recipehub-"]
    defaultCacheDuration: 5m
    apiVersion: credentialprovider.kubelet.k8s.io/v1
    env:
      - name: YC_REGISTRY_ID
        value: "$registry"
EOF

sudo tee /etc/rancher/k3s/config.yaml >/dev/null <<EOF
# RecipeHub HW8
tls-san:
  - "$ip"
secrets-encryption: true
write-kubeconfig-mode: "0600"
kube-apiserver-arg:
  - oidc-issuer-url=https://token.actions.githubusercontent.com
  - oidc-client-id=recipehub-hw8-k3s
  - oidc-username-claim=sub
  - "oidc-username-prefix=github:"
  - oidc-required-claim=ref=refs/heads/hw8
  - oidc-required-claim=repository=wurlinney/ITMO-ACS-Backend-2026-A
EOF

work=$(mktemp -d)
trap 'rm -f -- "$work/install.sh" "$work/helm.tgz" "$work/helm"; rmdir -- "$work"' EXIT
fetch=(curl -fsSL --retry 3 --connect-timeout 10 --max-time 180)
if ! command -v k3s >/dev/null; then
    "${fetch[@]}" https://get.k3s.io -o "$work/install.sh"
    sudo env INSTALL_K3S_VERSION=v1.35.11+k3s1 sh "$work/install.sh" server
else
    sudo systemctl restart k3s
fi
if ! command -v helm >/dev/null; then
    url=https://get.helm.sh/helm-v4.3.3-linux-amd64.tar.gz
    # Pin the official linux-amd64 checksum even when the VM cannot reach get.helm.sh.
    expected=6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656
    if [[ -n "${HELM_ARCHIVE:-}" ]]; then
        cp -- "$HELM_ARCHIVE" "$work/helm.tgz"
    else
        "${fetch[@]}" "$url" -o "$work/helm.tgz"
    fi
    printf '%s  %s\n' "$expected" "$work/helm.tgz" | sha256sum --check
    tar -xzf "$work/helm.tgz" -C "$work" --strip-components=1 linux-amd64/helm
    sudo install -m 0755 "$work/helm" /usr/local/bin/helm
fi
sudo k3s kubectl wait --for=condition=Ready node --all --timeout=3m
sudo k3s kubectl apply -f "$cloud/namespace.yaml"
helm version --short
