#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
script_dir=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$HOME/hw8"
cd "$(mktemp -d "$HOME/hw8/rollback.XXXXXXXX")"
echo "Logs: $PWD"
cp "$script_dir/catalog.sh" .
ns=hw8-drill-$(date +%s)-$$
k(){ sudo -n kubectl -n "$ns" "$@"; }
shop(){ sudo -n kubectl -n carpetshop "$@"; }
snapshot(){ shop get pods -o custom-columns=UID:.metadata.uid,READY:.status.containerStatuses[0].ready,RESTARTS:.status.containerStatuses[0].restartCount --no-headers | sort; }
snapshot > before
test "$(grep -c true before)" = 8
url=http://127.0.0.1/api/v1/carpets
health(){ test "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$url")" = 200; echo 'Catalog HTTP 200'; }
health
old=$(shop get deploy identity-service -o jsonpath='{.spec.template.spec.containers[0].image}')
target=$(shop get deploy cart-service -o jsonpath='{.spec.template.spec.containers[0].image}')
for ref in "$old" "$target";do sudo -n k3s crictl inspecti "$ref" >/dev/null;done
sudo -n kubectl create namespace "$ns"
cleanup(){ sudo -n kubectl delete namespace "$ns" --timeout=90s; }
trap cleanup EXIT
service=probe
d=deployment/probe
k create -f - <<EOF
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: {name: deny-all}
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: apps/v1
kind: Deployment
metadata: {name: probe}
spec:
  replicas: 1
  strategy:
    rollingUpdate: {maxSurge: 1, maxUnavailable: 0}
  selector: {matchLabels: {app: probe}}
  template:
    metadata: {labels: {app: probe}}
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 1
      containers:
      - name: probe
        image: $old
        imagePullPolicy: Never
        command: ["sleep","600"]
        resources:
          limits: {cpu: 50m, memory: 32Mi}
        readinessProbe:
          exec:
            command: ["test","-f","/app/services/identity-service/src/app.ts"]
          periodSeconds: 2
          failureThreshold: 1
EOF
# Use the delivery script's actual exit handler, rollback and status functions.
source <(sed -n '/^image(){/p; /^revision(){/p; /^show(){/,/^}/p; /^ready(){/,/^}/p; /^restore_selector(){/,/^}/p; /^rollback(){/,/^}/p; /^finish(){/,/^}/p' catalog.sh)
ready "$old"
rev=$(revision)
template(){ k get "$d" -o jsonpath='{.spec.template}' | sha256sum; }
original=$(template)
echo 'Candidate lacks the identity entrypoint. Readiness must fail.'
set +e
(
  set -e
  (while [[ ! -f stop ]];do curl -sS --max-time 3 -o /dev/null -w '%{http_code}\n' "$url" >>http.log || true; sleep 0.5;done) &
  monitor=$!
  trap finish EXIT
  k set image "$d" probe="$target"
  sleep 7
  show
  k get events --field-selector reason=Unhealthy |tail -2
  k rollout status "$d" --timeout=12s
) > attempt.log 2>&1
rc=$?
set -e
cat attempt.log
test "$rc" != 0
grep -q 'timed out' attempt.log
grep -qx ROLLBACK_OK attempt.log
test "$(template)" = "$original"
test "$(image)" = "$old"
k rollout history "$d"
snapshot > after
cmp before after
health
test -s http.log
if grep -vx 200 http.log;then exit 1;fi
echo 'Original template restored. Shop pod UIDs, readiness and restart counts unchanged.'
trap - EXIT
cleanup
echo AUTO_ROLLBACK_VERIFIED
