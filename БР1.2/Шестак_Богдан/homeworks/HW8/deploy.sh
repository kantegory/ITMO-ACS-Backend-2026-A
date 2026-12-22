#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

revision="${1:?Commit SHA is required}"
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || exit 2
services=(auth-service vacancy-service resume-service application-service api-gateway)
k=(kubectl --context k3d-job-search --namespace job-search)

# Fail before changing anything if the existing Lab 7 environment is incomplete.
command -v docker >/dev/null
command -v k3d >/dev/null
command -v kubectl >/dev/null
"${k[@]}" get namespace job-search >/dev/null
"${k[@]}" get secret job-search-secrets >/dev/null
"${k[@]}" get pvc data-postgres-0 data-rabbitmq-0 >/dev/null
for key in SECRET_KEY POSTGRES_PASSWORD RABBITMQ_PASSWORD; do
  test -n "$("${k[@]}" get secret job-search-secrets -o "jsonpath={.data.$key}")"
done

# Avoid overlapping deployments, including manual invocations on this server.
mkdir -p "$HOME/.cache/job-search-cicd"
exec 9>"$HOME/.cache/job-search-cicd/deploy.lock"
flock -n 9 || { echo 'Another Lab 7 deployment is running'; exit 1; }

diagnostics() {
  echo 'Deployment failed; PVC and databases are left intact. No automatic rollback performed.'
  "${k[@]}" get pods,svc,pvc,ingress || true
  "${k[@]}" get events --sort-by=.lastTimestamp | tail -30 || true
}
trap diagnostics ERR

docker load -i images.tar.gz
images=()
for service in "${services[@]}"; do
  images+=("job-search/$service:$revision")
done
k3d image import -c job-search "${images[@]}"

# Server-side validation of the entire release precedes any changes.
"${k[@]}" apply --dry-run=server -f manifests.yaml >/dev/null
"${k[@]}" apply -f manifests.yaml
for name in postgres rabbitmq; do
  "${k[@]}" rollout status "statefulset/$name" --timeout=300s
done
for name in "${services[@]}" gateway; do
  "${k[@]}" rollout status "deployment/$name" --timeout=300s
done

# Check the external routing chain and the aggregated OpenAPI endpoint.
curl --fail --silent --show-error --retry 12 --retry-delay 5 --retry-all-errors \
  --connect-timeout 5 --max-time 30 http://127.0.0.1:8081/health
echo
curl --fail --silent --show-error --retry 6 --retry-delay 5 --retry-all-errors \
  --connect-timeout 5 --max-time 30 http://127.0.0.1:8081/openapi.json -o /dev/null
"${k[@]}" get pods,svc,pvc,ingress
echo "Deployed revision $revision"
