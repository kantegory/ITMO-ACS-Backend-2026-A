#!/usr/bin/env bash
set -euo pipefail

[[ "$EUID" == 0 && "$#" == 1 ]] || { echo 'Usage: sudo bash install-deploy.sh deploy-key.pub' >&2; exit 2; }
# A CI key is dedicated to this one command. Run this script again to rotate it.
read -r key_type key_data _ < "$1"
[[ "$key_type" == ssh-ed25519 && "$key_data" =~ ^[A-Za-z0-9+/=]+$ ]]
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if ! id jobsearch-ci >/dev/null 2>&1; then
  useradd --system --create-home --shell /bin/bash jobsearch-ci
fi
deploy_home=$(getent passwd jobsearch-ci | cut -d: -f6)
install -o root -g root -m 0755 deploy.sh /usr/local/sbin/jobsearch-hw8-deploy

rule=$(mktemp)
trap 'rm -f "$rule"' EXIT
printf '%s\n' 'jobsearch-ci ALL=(root) NOPASSWD: /usr/local/sbin/jobsearch-hw8-deploy' > "$rule"
visudo -cf "$rule" >/dev/null
install -o root -g root -m 0440 "$rule" /etc/sudoers.d/jobsearch-hw8

install -d -o jobsearch-ci -g jobsearch-ci -m 0700 "$deploy_home/.ssh"
printf 'restrict,command="sudo -n /usr/local/sbin/jobsearch-hw8-deploy \\"$SSH_ORIGINAL_COMMAND\\"" %s %s\n' \
  "$key_type" "$key_data" > "$deploy_home/.ssh/authorized_keys"
chown jobsearch-ci:jobsearch-ci "$deploy_home/.ssh/authorized_keys"
chmod 0600 "$deploy_home/.ssh/authorized_keys"
