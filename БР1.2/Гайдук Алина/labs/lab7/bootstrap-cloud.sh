#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 || -z "${SSH_CONNECTION:-}" ]]; then
    printf 'Usage from an SSH session on the cloud VM: %s <images.tar> <image-tag>\n' "$0" >&2
    exit 2
fi

images=$(realpath -- "$1")
image_tag=$2
lab_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
read -r ssh_peer _ <<< "$SSH_CONNECTION"
k3s_version=v1.35.5+k3s1
helm_version=v4.3.3

if ! command -v ufw >/dev/null; then
    sudo apt-get update
    sudo apt-get install -y --no-install-recommends ufw
fi
sudo ufw allow from "$ssh_peer" to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow from 10.42.0.0/16
sudo ufw allow from 10.43.0.0/16
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw --force enable

temp_dir=$(mktemp -d)
trap 'rm -f -- "$temp_dir/k3s-install.sh" "$temp_dir/helm.tar.gz" "$temp_dir/helm.tar.gz.sha256sum" "$temp_dir/helm"; rmdir -- "$temp_dir"' EXIT

if ! command -v k3s >/dev/null; then
    curl -fsSL --retry 2 --connect-timeout 8 --max-time 25 \
        https://get.k3s.io -o "$temp_dir/k3s-install.sh"
    sudo env INSTALL_K3S_VERSION="$k3s_version" sh "$temp_dir/k3s-install.sh"
fi

if ! command -v helm >/dev/null; then
    helm_url="https://get.helm.sh/helm-$helm_version-linux-amd64.tar.gz"
    curl -fsSL --retry 2 --connect-timeout 8 --max-time 120 \
        "$helm_url" -o "$temp_dir/helm.tar.gz"
    curl -fsSL --retry 2 --connect-timeout 8 --max-time 15 \
        "$helm_url.sha256sum" -o "$temp_dir/helm.tar.gz.sha256sum"
    expected=$(awk 'NR == 1 {print $1}' "$temp_dir/helm.tar.gz.sha256sum")
    actual=$(sha256sum "$temp_dir/helm.tar.gz" | cut -d ' ' -f 1)
    if [[ -z "$expected" || "$expected" != "$actual" ]]; then
        printf 'Helm checksum does not match\n' >&2
        exit 1
    fi
    tar -xzf "$temp_dir/helm.tar.gz" -C "$temp_dir" --strip-components=1 linux-amd64/helm
    sudo install -m 0755 "$temp_dir/helm" /usr/local/bin/helm
fi

install -d -m 0700 "$HOME/.kube"
export KUBECONFIG="$HOME/.kube/recipehub-lab7.yaml"
sudo install -m 0600 -o "$(id -un)" /etc/rancher/k3s/k3s.yaml "$KUBECONFIG"
context=$(kubectl config current-context)
kubectl wait --for=condition=Ready node --all --timeout=2m
sudo k3s ctr images import "$images"
bash "$lab_dir/deploy.sh" "$context" "$image_tag"
bash "$lab_dir/deploy-monitoring.sh" "$context"
