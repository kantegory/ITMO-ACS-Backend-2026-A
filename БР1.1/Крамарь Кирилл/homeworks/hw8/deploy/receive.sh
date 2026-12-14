#!/usr/bin/env bash
# Restricted SSH receiver for GitHub Actions. Installed at ~/itmo-hw8/bin/receive.
set -euo pipefail
export LC_ALL=C
revision=${1:-}
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { echo 'Expected a full Git commit SHA' >&2; exit 2; }

state="$HOME/itmo-hw8"
cache="$state/actions-repository.git"
source='БР1.1/Крамарь Кирилл/homeworks/hw8'
branch=hw8-cloud-cicd
umask 077
mkdir -p "$state/actions-releases"
exec 9>"$state/actions-deploy.lock"
flock -w 600 9
[[ -d $cache ]] || git init --bare -q "$cache"
git --git-dir="$cache" fetch -q --no-tags https://github.com/anotherash/study-backend.git "refs/heads/$branch"
head=$(git --git-dir="$cache" rev-parse FETCH_HEAD)
[[ $head == "$revision" ]] || { echo 'Revision is no longer the branch head' >&2; exit 3; }

stage=$(mktemp -d "$state/actions-releases/.stage.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
git --git-dir="$cache" archive "$revision:$source" release.sh check_public.py public-cert.pem |
  tar -xf - -C "$stage"
cat > "$stage/images.gz"
gzip -t "$stage/images.gz"
cd "$stage"
bash release.sh "$revision"
printf 'GitHub Actions deployment passed: %s\n' "$revision"
