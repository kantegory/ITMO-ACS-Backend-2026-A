#!/usr/bin/env bash
# Called by sshd through a forced command for the deployment key.
set -euo pipefail
export LC_ALL=C
revision=${SSH_ORIGINAL_COMMAND:-}
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { echo "Expected a full Git commit SHA" >&2; exit 2; }

state="$HOME/itmo-hw6"
baseline="$HOME/itmo-lab4"
cache="$state/repository.git"
source='БР1.1/Крамарь Кирилл/homeworks/hw6/app'
branch=hw6-autodeploy
umask 077
mkdir -p "$state/releases"
exec 9>"$state/deploy.lock"
flock -w 600 9
[[ -d $cache ]] || git init --bare -q "$cache"
git --git-dir="$cache" fetch -q --no-tags https://github.com/anotherash/study-backend.git "refs/heads/$branch"
head=$(git --git-dir="$cache" rev-parse FETCH_HEAD)
[[ $head == "$revision" ]] || { echo "Revision is no longer the branch head" >&2; exit 3; }
release="$state/releases/$revision"
if [[ ! -d $release ]]; then
    stage=$(mktemp -d "$state/releases/.stage.XXXXXX")
    trap 'rm -rf -- "$stage"' EXIT
    git --git-dir="$cache" archive "$revision:$source" | tar -xf - -C "$stage"
    mv "$stage" "$release"
fi

start_release() {
    local dir=$1 sha=$2
    sudo -n env DEPLOY_REVISION="$sha" docker compose --env-file "$baseline/.env" \
        -p itmo-lab4 -f "$dir/docker-compose.yml" up -d --build --wait --wait-timeout 240
}
previous=$(readlink -f "$state/current" || true)
[[ -f "$previous/docker-compose.yml" ]] || previous="$baseline"
if start_release "$release" "$revision" &&
    curl -fsS --max-time 10 http://127.0.0.1/health |
        python3 -c 'import json,sys; p=json.load(sys.stdin); sys.exit(p.get("revision") != sys.argv[1] or p.get("status") != "ok")' "$revision"; then
    ln -sfn "$release" "$state/current.next"
    mv -Tf "$state/current.next" "$state/current"
    echo "Deployed $revision"
else
    echo "Deployment failed. Restoring previous configuration." >&2
    start_release "$previous" "$(basename "$previous")"
    exit 1
fi
