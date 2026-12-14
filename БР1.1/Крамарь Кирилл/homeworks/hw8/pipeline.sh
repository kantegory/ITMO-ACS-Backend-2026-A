#!/usr/bin/env bash
set -euo pipefail
rev="${1:?Передайте SHA коммита}"
[[ "$rev" =~ ^[0-9a-f]{40}$ ]]
root="$(git rev-parse --show-toplevel)"
dir='БР1.1/Крамарь Кирилл/homeworks/hw8'
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
git -C "$root" archive "$rev:$dir" | tar -xf - -C "$stage"
cd "$stage"
images=()
for app in auth-service recipe-service interaction-service api-gateway; do
  tag="itmo/$app:$rev"
  docker build --platform linux/amd64 --provenance=false -f "app/docker/$app.Dockerfile" -t "$tag" app
  docker run --rm --platform linux/amd64 "$tag" node --check "dist/$app/app.js"
  images+=("$tag")
done
docker run --rm --platform linux/amd64 -e APP_HOST=127.0.0.1 -e "DEPLOY_REVISION=$rev" --entrypoint node "itmo/api-gateway:$rev" -e '
  const child = require("node:child_process").spawn(process.execPath, ["dist/api-gateway/app.js"], {stdio:"inherit"});
  (async () => {
    try {
      for (let i = 0; i < 50; i++) {
        const response = await fetch("http://127.0.0.1:8000/health").catch(() => null);
        if (response?.ok) {
          const health = await response.json();
          if (health.revision !== process.env.DEPLOY_REVISION || health.status !== "ok") throw Error("Unexpected health response");
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      throw Error("Gateway startup timed out");
    } finally { child.kill(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });'
echo "CI passed: four amd64 images, revision $rev"
if [[ ${HW8_CI_ONLY:-0} == 1 ]]; then
  exit 0
fi
: "${HW8_SSH:?Укажите путь к исполняемому SSH-обработчику}"
# Each invocation stages its own files. Upload completion precedes deployment.
remote_dir="$("$HW8_SSH" 'umask 077; mkdir -p ~/itmo-hw8; mktemp -d ~/itmo-hw8/run.XXXXXXXX')"
[[ "$remote_dir" =~ ^/home/ubuntu/itmo-hw8/run\.[a-zA-Z0-9]+$ ]]
tar -cf - release.sh public-cert.pem check_public.py | "$HW8_SSH" "tar -xf - -C '$remote_dir'"
docker save --platform linux/amd64 "${images[@]}" | gzip -1 | "$HW8_SSH" "cat > '$remote_dir/images.gz'"
"$HW8_SSH" "cd '$remote_dir' && flock -w 300 ../deploy.lock bash release.sh '$rev'"
args=(--cacert public-cert.pem --noproxy '*' -fsS --max-time 20)
if [[ -n "${LAB_INTERFACE:-}" ]]; then args+=(--interface "$LAB_INTERFACE"); fi
curl "${args[@]}" https://90.156.214.237/health | python3 -c 'import json,sys; v=json.load(sys.stdin); assert v["status"]=="ok" and v["revision"]==sys.argv[1]; print(v)' "$rev"
CURL_CA_BUNDLE="$PWD/public-cert.pem" python3 check_public.py https://90.156.214.237
echo "Public API passed: $rev"
